import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { finalizeTspEnvelopeCompletion } from '@bchatsign/ee/server-only/signing/csc/finalize-tsp-completion';
import { addRejectionStampToPdf } from '@bchatsign/lib/server-only/pdf/add-rejection-stamp-to-pdf';
import { generateAuditLogPdf } from '@bchatsign/lib/server-only/pdf/generate-audit-log-pdf';
import { generateCertificatePdf } from '@bchatsign/lib/server-only/pdf/generate-certificate-pdf';
import { getLastPageDimensions } from '@bchatsign/lib/server-only/pdf/get-page-size';
import { resolvePublicAssetPath } from '@bchatsign/lib/server-only/pdf/resolve-public-asset-path';
import { prisma } from '@bchatsign/prisma';
import { signPdf } from '@bchatsign/signing';
import { degrees, PDFDocument } from '@cantoo/pdf-lib';
import { PDF, rgb } from '@libpdf/core';
import type { DocumentData, Envelope, EnvelopeContent, EnvelopeItem, Field } from '@prisma/client';
import {
  DocumentStatus,
  EnvelopeType,
  FieldType,
  IcpBrasilChainValidationStatus,
  InternalValidationStatus,
  ItiReportValidationStatus,
  PdfSignatureValidationStatus,
  RecipientRole,
  SigningStatus,
  WebhookTriggerEvents,
} from '@prisma/client';
import { nanoid } from 'nanoid';
import { renderSVG } from 'uqr';
import { NEXT_PUBLIC_WEBAPP_URL } from '../../../constants/app';
import { AppError, AppErrorCode } from '../../../errors/app-error';
import { resolveLocalSigningCredentials } from '../../../server-only/cert/signing-certificate-service';
import { loadContentImages } from '../../../server-only/data-content/load-content-images';
import type { CertificateOverlayCommand } from '../../../server-only/pdf/certificate-summary-overlay';
import {
  getCertificateOverlayDrawCommands,
  getCertificateOverlayLines,
} from '../../../server-only/pdf/certificate-summary-overlay';
import { EVIDENCE_TIME_ZONE } from '../../../server-only/pdf/format-evidence-date-time';
import { insertFieldInPDFV1 } from '../../../server-only/pdf/insert-field-in-pdf-v1';
import { insertPageOverlays } from '../../../server-only/pdf/insert-page-overlay';
import { legacy_insertFieldInPDF } from '../../../server-only/pdf/legacy-insert-field-in-pdf';
import { getTeamSettings } from '../../../server-only/team/get-team-settings';
import { generateSealedPdfToken, SEALED_PDF_TOKEN_TTL_MS } from '../../../server-only/validation';
import { triggerWebhook } from '../../../server-only/webhooks/trigger/trigger-webhook';
import { DOCUMENT_AUDIT_LOG_TYPE, type TDocumentAuditLog } from '../../../types/document-audit-logs';
import { isTspEnvelope } from '../../../types/signature-level';
import { mapEnvelopeToWebhookDocumentPayload, ZWebhookDocumentSchema } from '../../../types/webhook-payload';
import { prefixedId } from '../../../universal/id';
import { getFileServerSide } from '../../../universal/upload/get-file.server';
import { putPdfFileServerSide } from '../../../universal/upload/put-file.server';
import { fieldsContainUnsignedRequiredField } from '../../../utils/advanced-fields-helpers';
import { isDocumentCompleted } from '../../../utils/document';
import { createDocumentAuditLogData } from '../../../utils/document-audit-logs';
import { mapDocumentIdToSecondaryId } from '../../../utils/envelope';
import { svgToPng } from '../../../utils/images/svg-to-png';
import { jobs } from '../../client';
import type { JobRunIO } from '../../client/_internal/job';
import type { TSealDocumentJobDefinition } from './seal-document';

export const run = async ({ payload, io }: { payload: TSealDocumentJobDefinition; io: JobRunIO }) => {
  const { documentId, sendEmail = true, isResealing = false, requestMetadata } = payload;

  const { envelopeId, envelopeStatus, isRejected } = await io.runTask('seal-document', async () => {
    const envelope = await prisma.envelope.findFirstOrThrow({
      where: {
        type: EnvelopeType.DOCUMENT,
        secondaryId: mapDocumentIdToSecondaryId(documentId),
      },
      include: {
        user: {
          select: {
            name: true,
            email: true,
          },
        },
        team: {
          select: {
            organisationId: true,
          },
        },
        documentMeta: true,
        recipients: true,
        fields: {
          include: {
            signature: true,
          },
        },
        envelopeItems: {
          include: {
            documentData: true,
            field: {
              include: {
                signature: true,
              },
            },
            contents: true,
          },
        },
      },
    });

    if (envelope.envelopeItems.length === 0) {
      throw new Error('At least one envelope item required');
    }

    const settings = await getTeamSettings({
      userId: envelope.userId,
      teamId: envelope.teamId,
    });

    // Ensure all CC recipients are marked as signed
    await prisma.recipient.updateMany({
      where: {
        envelopeId: envelope.id,
        role: RecipientRole.CC,
      },
      data: {
        signingStatus: SigningStatus.SIGNED,
      },
    });

    const isComplete =
      envelope.recipients.some((recipient) => recipient.signingStatus === SigningStatus.REJECTED) ||
      envelope.recipients.every(
        (recipient) => recipient.signingStatus === SigningStatus.SIGNED || recipient.role === RecipientRole.CC,
      );

    if (!isComplete) {
      throw new AppError(AppErrorCode.UNKNOWN_ERROR, {
        message: 'Document is not complete',
      });
    }

    let { envelopeItems } = envelope;

    const fields = envelope.fields;

    if (envelopeItems.length < 1) {
      throw new Error(`Document ${envelope.id} has no envelope items`);
    }

    const recipientsWithoutCCers = envelope.recipients.filter((recipient) => recipient.role !== RecipientRole.CC);

    // Determine if the document has been rejected by checking if any recipient has rejected it
    const rejectedRecipient = recipientsWithoutCCers.find(
      (recipient) => recipient.signingStatus === SigningStatus.REJECTED,
    );

    const isRejected = Boolean(rejectedRecipient);

    // Get the rejection reason from the rejected recipient
    const rejectionReason = rejectedRecipient?.rejectionReason ?? '';

    // Skip the field check if the document is rejected
    if (!isRejected && fieldsContainUnsignedRequiredField(fields)) {
      throw new Error(`Document ${envelope.id} has unsigned required fields`);
    }

    if (isResealing) {
      // If we're resealing we want to use the initial data for the document
      // so we aren't placing fields on top of eachother.
      envelopeItems = envelopeItems.map((envelopeItem) => ({
        ...envelopeItem,
        documentData: {
          ...envelopeItem.documentData,
          data: envelopeItem.documentData.initialData,
        },
      }));
    }

    if (!envelope.qrToken) {
      await prisma.envelope.update({
        where: {
          id: envelope.id,
        },
        data: {
          qrToken: prefixedId('qr'),
        },
      });
    }

    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
    const envelopeCompletedAuditLog = createDocumentAuditLogData({
      type: DOCUMENT_AUDIT_LOG_TYPE.DOCUMENT_COMPLETED,
      envelopeId: envelope.id,
      requestMetadata,
      user: null,
      data: {
        transactionId: nanoid(),
        ...(isRejected ? { isRejected: true, rejectionReason: rejectionReason } : {}),
      },
    });

    const finalEnvelopeStatus = isRejected ? DocumentStatus.REJECTED : DocumentStatus.COMPLETED;

    if (isTspEnvelope(envelope)) {
      if (isResealing) {
        throw new AppError(AppErrorCode.NOT_SETUP, {
          message: 'Re-sealing TSP envelopes is not supported — recipient signatures cannot be regenerated externally.',
        });
      }

      if (isRejected) {
        throw new AppError(AppErrorCode.NOT_SETUP, {
          message:
            'TSP envelope rejection is not supported in V1 — rejection stamps would invalidate PAdES signatures.',
        });
      }

      await finalizeTspEnvelopeCompletion({
        envelope,
        envelopeCompletedAuditLog,
        requestMetadata,
      });

      return {
        envelopeId: envelope.id,
        envelopeStatus: envelope.status,
        isRejected,
      };
    }

    // Pre-fetch all PDF data so we can read dimensions and pass it
    // to decorateAndSignPdf without fetching again.
    const prefetchedItems = await Promise.all(
      envelopeItems.map(async (envelopeItem) => {
        const pdfData = await getFileServerSide(envelopeItem.documentData);

        return { envelopeItem, pdfData };
      }),
    );

    const needsCertificate = settings.includeSigningCertificate;
    const needsAuditLog = settings.includeAuditLog;

    const newDocumentData: DecoratedDocumentData[] = [];

    for (const { envelopeItem, pdfData } of prefetchedItems) {
      const originalEnvelopeItem = envelope.envelopeItems.find((item) => item.id === envelopeItem.id);

      if (!originalEnvelopeItem) {
        throw new Error(`Envelope item fields not found for envelope item ${envelopeItem.id}`);
      }

      const envelopeItemFields = originalEnvelopeItem.field;

      // Contents are inserted into the PDF when the envelope is sent, so the
      // current bytes already carry them and must not be drawn again. Only a
      // reseal starts over from the `initialData` and has to reinsert them.
      const envelopeItemContents = isResealing ? originalEnvelopeItem.contents : [];

      let makeCertificatePdf: DecorateAndSignPdfOptions['makeCertificatePdf'] = null;
      let makeAuditLogPdf: DecorateAndSignPdfOptions['makeAuditLogPdf'] = null;

      if (needsCertificate || needsAuditLog) {
        const pdfDoc = await PDF.load(pdfData);

        const { width: pageWidth, height: pageHeight } = getLastPageDimensions(pdfDoc);

        const additionalAuditLogs = [
          // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
          {
            ...envelopeCompletedAuditLog,
            id: '',
            createdAt: new Date(),
          } as TDocumentAuditLog,
        ];

        const certificatePayloadBase = {
          envelope: {
            ...envelope,
            status: finalEnvelopeStatus,
          },
          recipients: envelope.recipients,
          fields,
          language: envelope.documentMeta.language,
          envelopeOwner: {
            email: envelope.user.email,
            name: envelope.user.name || '',
          },
          envelopeItems: envelopeItems.map((item) => item.title),
          pageWidth,
          pageHeight,
          additionalAuditLogs,
        };

        makeCertificatePdf = needsCertificate
          ? async ({ baseDocumentSha256 }) =>
              generateCertificatePdf({
                ...certificatePayloadBase,
                baseDocumentSha256,
              })
          : null;

        makeAuditLogPdf = needsAuditLog ? async () => generateAuditLogPdf(certificatePayloadBase) : null;
      }

      const result = await decorateAndSignPdf({
        envelope: {
          id: envelope.id,
          title: envelope.title,
          useLegacyFieldInsertion: envelope.useLegacyFieldInsertion,
          internalVersion: envelope.internalVersion,
          certificateAllPages: envelope.certificateAllPages,
          certificatePosition: envelope.certificatePosition,
          qrToken: envelope.qrToken,
        },
        organisationId: envelope.team.organisationId,
        envelopeItem,
        envelopeItemFields,
        envelopeItemContents,
        isRejected,
        rejectionReason,
        pdfData,
        makeCertificatePdf,
        makeAuditLogPdf,
      });

      newDocumentData.push(result);
    }

    await prisma.$transaction(async (tx) => {
      for (const {
        oldDocumentDataId,
        newDocumentDataId,
        baseDocumentSha256,
        sealedPdfSha256,
        sealedAt,
        sealedTimezone,
        sealingCertificateSubject,
        sealingCertificateIssuer,
        sealingCertificateSerialNumber,
        sealingCertificateValidFrom,
        sealingCertificateValidTo,
        sealingSignatureStatus,
        sealingCertificateChainStatus,
        pdfSignatureValidationStatus,
        icpBrasilChainValidationStatus,
        internalValidationStatus,
        sealedPdfPublicTokenHash,
        sealedPdfPublicUrlExpiresAt,
      } of newDocumentData) {
        const existingItem = await tx.envelopeItem.findUnique({
          where: {
            envelopeId: envelope.id,
            documentDataId: oldDocumentDataId,
          },
          select: {
            id: true,
            sealedPdfSha256: true,
            itiReportValidationStatus: true,
          },
        });

        const isReseal = existingItem?.sealedPdfSha256 !== sealedPdfSha256;
        const invalidateItiReport = isReseal && existingItem?.itiReportValidationStatus !== null;

        await tx.envelopeItem.update({
          where: {
            envelopeId: envelope.id,
            documentDataId: oldDocumentDataId,
          },
          data: {
            documentDataId: newDocumentDataId,
            baseDocumentSha256,
            sealedPdfSha256,
            sealedAt,
            sealedTimezone,
            sealingCertificateSubject,
            sealingCertificateIssuer,
            sealingCertificateSerialNumber,
            sealingCertificateValidFrom,
            sealingCertificateValidTo,
            sealingSignatureStatus,
            sealingCertificateChainStatus,
            pdfSignatureValidationStatus,
            icpBrasilChainValidationStatus,
            internalValidationStatus,
            sealedPdfPublicTokenHash,
            sealedPdfPublicUrlExpiresAt,
            ...(invalidateItiReport
              ? {
                  itiReportValidationStatus: ItiReportValidationStatus.PENDING,
                  itiReportValidatedHash: null,
                }
              : {}),
          },
        });
      }

      await tx.envelope.update({
        where: {
          id: envelope.id,
        },
        data: {
          status: finalEnvelopeStatus,
          completedAt: new Date(),
        },
      });

      await tx.documentAuditLog.create({
        data: envelopeCompletedAuditLog,
      });
    });

    return {
      envelopeId: envelope.id,
      envelopeStatus: envelope.status,
      isRejected,
    };
  });

  const updatedEnvelope = await prisma.envelope.findFirstOrThrow({
    where: {
      id: envelopeId,
    },
    include: {
      documentMeta: true,
      recipients: true,
    },
  });

  await triggerWebhook({
    event: isRejected ? WebhookTriggerEvents.DOCUMENT_REJECTED : WebhookTriggerEvents.DOCUMENT_COMPLETED,
    data: ZWebhookDocumentSchema.parse(mapEnvelopeToWebhookDocumentPayload(updatedEnvelope)),
    userId: updatedEnvelope.userId,
    teamId: updatedEnvelope.teamId ?? undefined,
  });

  let shouldSendCompletedEmail = sendEmail && !isResealing && !isRejected;

  if (isResealing && !isDocumentCompleted(envelopeStatus)) {
    shouldSendCompletedEmail = sendEmail;
  }

  if (shouldSendCompletedEmail) {
    await jobs.triggerJob({
      name: 'send.document.completed.emails',
      payload: {
        envelopeId,
        requestMetadata,
      },
    });
  }
};

type DecorateAndSignPdfOptions = {
  envelope: Pick<
    Envelope,
    | 'id'
    | 'title'
    | 'useLegacyFieldInsertion'
    | 'internalVersion'
    | 'certificateAllPages'
    | 'certificatePosition'
    | 'qrToken'
  >;
  organisationId: string;
  envelopeItem: EnvelopeItem & { documentData: DocumentData };
  envelopeItemFields: Field[];
  envelopeItemContents: EnvelopeContent[];
  isRejected: boolean;
  rejectionReason: string;
  pdfData: Uint8Array;
  makeCertificatePdf: ((hashes: { baseDocumentSha256: string }) => Promise<PDF>) | null;
  makeAuditLogPdf: (() => Promise<PDF>) | null;
};

type DecoratedDocumentData = {
  oldDocumentDataId: string;
  newDocumentDataId: string;
  baseDocumentSha256: string;
  sealedPdfSha256: string;
  sealedAt: Date;
  sealedTimezone: string;
  sealingCertificateSubject: string | null;
  sealingCertificateIssuer: string | null;
  sealingCertificateSerialNumber: string | null;
  sealingCertificateValidFrom: Date | null;
  sealingCertificateValidTo: Date | null;
  sealingSignatureStatus: string;
  sealingCertificateChainStatus: string;
  pdfSignatureValidationStatus: PdfSignatureValidationStatus;
  icpBrasilChainValidationStatus: IcpBrasilChainValidationStatus;
  internalValidationStatus: InternalValidationStatus;
  sealedPdfPublicTokenHash: string;
  sealedPdfPublicUrlExpiresAt: Date;
};

/**
 * Normalize, flatten and insert fields into a PDF document.
 */
const decorateAndSignPdf = async ({
  envelope,
  organisationId,
  envelopeItem,
  envelopeItemFields,
  envelopeItemContents,
  isRejected,
  rejectionReason,
  pdfData,
  makeCertificatePdf,
  makeAuditLogPdf,
}: DecorateAndSignPdfOptions): Promise<DecoratedDocumentData> => {
  let pdfDoc = await PDF.load(pdfData);

  // Normalize and flatten layers that could cause issues with the signature
  pdfDoc.flattenAll();
  // Upgrade to PDF 1.7 for better compatibility with signing
  pdfDoc.upgradeVersion('1.7');

  // Taken before the certificate and audit log pages are appended.
  const documentPageCount = pdfDoc.getPageCount();

  // Add per-page certificate overlay if enabled
  if (envelope.certificateAllPages) {
    const fontBytes = new Uint8Array(fs.readFileSync(resolvePublicAssetPath('fonts/open-sans-latin-300-normal.ttf')));
    const font = pdfDoc.embedFont(fontBytes);
    const pages = pdfDoc.getPages();

    const fontSize = 8;
    const overlayColor = rgb(100 / 255, 116 / 255, 139 / 255); // #64748B

    const qrToken = envelope.qrToken ?? null;
    const validationLink = qrToken ? `${NEXT_PUBLIC_WEBAPP_URL()}/share/${qrToken}` : null;
    const signatureIds = envelopeItemFields
      .filter(
        (field) => field.inserted && (field.type === FieldType.SIGNATURE || field.type === FieldType.FREE_SIGNATURE),
      )
      .map((field) => field.secondaryId.toUpperCase());
    const overlayLines = getCertificateOverlayLines({
      envelopeId: envelope.id,
      signatureIds,
      validationUrl: validationLink,
    });

    // Generate QR code image once (reused across all pages)
    let qrImageBuffer: Uint8Array | null = null;

    if (validationLink) {
      const qrSvg = renderSVG(validationLink, { ecc: 'Q' });
      qrImageBuffer = await svgToPng(qrSvg);
    }

    for (const page of pages) {
      const commands: CertificateOverlayCommand[] = getCertificateOverlayDrawCommands({
        position: envelope.certificatePosition,
        pageWidth: page.width,
        pageHeight: page.height,
        lines: overlayLines,
        fontSize,
        getTextWidth: (text) => font.getTextWidth(text, fontSize),
        validationLink,
      });

      for (const command of commands) {
        if (command.kind === 'text') {
          page.drawText(command.text, {
            x: command.x,
            y: command.y,
            size: fontSize,
            font,
            color: overlayColor,
            ...(command.rotate ? { rotate: command.rotate } : {}),
          });
        } else if (command.kind === 'qr' && qrImageBuffer) {
          const qrImage = await pdfDoc.embedPng(qrImageBuffer);

          page.drawImage(qrImage, {
            x: command.x,
            y: command.y,
            width: command.size,
            height: command.size,
          });
        } else if (command.kind === 'vertical-label') {
          page.drawText(command.text, {
            x: command.x,
            y: command.y,
            size: command.fontSize,
            font,
            color: overlayColor,
            rotate: degrees(90),
          });
        }
      }
    }
  }

  // Handle V1 and legacy insertions.
  if (envelope.internalVersion === 1) {
    const legacy_pdfLibDoc = await PDFDocument.load(await pdfDoc.save({ useXRefStream: true }));

    for (const field of envelopeItemFields) {
      if (field.inserted) {
        if (envelope.useLegacyFieldInsertion) {
          await legacy_insertFieldInPDF(legacy_pdfLibDoc, field);
        } else {
          await insertFieldInPDFV1(legacy_pdfLibDoc, field);
        }
      }
    }

    // Should never run into issues with this flatten since all
    // arcoFields are created by pdf-lib itself.
    legacy_pdfLibDoc.getForm().flatten();

    await pdfDoc.reload(await legacy_pdfLibDoc.save());
  }

  // Handle V2 envelope insertions.
  if (envelope.internalVersion === 2) {
    const images = await loadContentImages(envelopeItemContents);

    await insertPageOverlays({
      pdfDoc,
      fields: envelopeItemFields,
      contents: envelopeItemContents,
      images,
    });
  }

  // Stamped after the fields and contents so opaque contents cannot hide it.
  if (isRejected) {
    await addRejectionStampToPdf(pdfDoc, rejectionReason, { pageCount: documentPageCount });
  }

  // Re-flatten the form to handle our checkbox and radio fields that
  // create native arcoFields
  pdfDoc.flattenAll();

  const baseDocumentBytes = await pdfDoc.save({ useXRefStream: true });
  const baseDocumentSha256 = crypto.createHash('sha256').update(baseDocumentBytes).digest('hex');
  pdfDoc = await PDF.load(baseDocumentBytes);

  // The post-seal hash cannot be embedded before signing because writing it into the PDF changes that hash.
  // The status enum values (VALID/INVALID/etc) and `sealedPdfSha256` are derived from the
  // signing step below, so on a first seal the certificate prints placeholders ("—")
  // and a re-seal will rewrite the block with the canonical values.
  const [certificateDoc, auditLogDoc] = await Promise.all([
    makeCertificatePdf ? makeCertificatePdf({ baseDocumentSha256 }) : null,
    makeAuditLogPdf ? makeAuditLogPdf() : null,
  ]);

  if (certificateDoc) {
    await pdfDoc.copyPagesFrom(
      certificateDoc,
      Array.from({ length: certificateDoc.getPageCount() }, (_, index) => index),
    );
  }

  if (auditLogDoc) {
    await pdfDoc.copyPagesFrom(
      auditLogDoc,
      Array.from({ length: auditLogDoc.getPageCount() }, (_, index) => index),
    );
  }

  pdfDoc = await PDF.load(await pdfDoc.save({ useXRefStream: true }));

  const localCredentials = await resolveLocalSigningCredentials(organisationId);
  const signedPdf = await signPdf({ pdf: pdfDoc, localCredentials });
  const pdfBytes = signedPdf.bytes;
  const sealedPdfSha256 = crypto.createHash('sha256').update(pdfBytes).digest('hex');
  const sealedAt = new Date();

  const { name } = path.parse(envelopeItem.title);

  // Add suffix based on document status
  const suffix = isRejected ? '_rejected.pdf' : '_signed.pdf';

  const { documentData: newDocumentData } = await putPdfFileServerSide(
    {
      name: `${name}${suffix}`,
      type: 'application/pdf',
      arrayBuffer: async () => Promise.resolve(pdfBytes),
    },
    envelopeItem.documentData.initialData,
  );

  const { tokenHash: sealedPdfPublicTokenHash } = generateSealedPdfToken();
  const sealedPdfPublicUrlExpiresAt = new Date(Date.now() + SEALED_PDF_TOKEN_TTL_MS());

  const pdfSignatureValidationStatus = mapSignatureValidationStatus(signedPdf.certificateMetadata.signatureStatus);
  const icpBrasilChainValidationStatus = mapChainValidationStatus(signedPdf.certificateMetadata.certificateChainStatus);
  const internalValidationStatus =
    pdfSignatureValidationStatus === PdfSignatureValidationStatus.VALID &&
    icpBrasilChainValidationStatus === IcpBrasilChainValidationStatus.VALID
      ? InternalValidationStatus.APPROVED
      : InternalValidationStatus.WARNING;

  return {
    oldDocumentDataId: envelopeItem.documentData.id,
    newDocumentDataId: newDocumentData.id,
    baseDocumentSha256,
    sealedPdfSha256,
    sealedAt,
    sealedTimezone: EVIDENCE_TIME_ZONE,
    sealingCertificateSubject: signedPdf.certificateMetadata.subject,
    sealingCertificateIssuer: signedPdf.certificateMetadata.issuer,
    sealingCertificateSerialNumber: signedPdf.certificateMetadata.serialNumber,
    sealingCertificateValidFrom: signedPdf.certificateMetadata.validFrom,
    sealingCertificateValidTo: signedPdf.certificateMetadata.validTo,
    sealingSignatureStatus: signedPdf.certificateMetadata.signatureStatus,
    sealingCertificateChainStatus: signedPdf.certificateMetadata.certificateChainStatus,
    pdfSignatureValidationStatus,
    icpBrasilChainValidationStatus,
    internalValidationStatus,
    sealedPdfPublicTokenHash,
    sealedPdfPublicUrlExpiresAt,
  };
};

const mapSignatureValidationStatus = (raw: string | null | undefined): PdfSignatureValidationStatus => {
  const normalized = (raw ?? '').toUpperCase().trim();

  switch (normalized) {
    case 'VALID':
    case 'OK':
    case 'PASSED':
    case 'SUCCESS':
      return PdfSignatureValidationStatus.VALID;
    case 'INVALID':
    case 'FAILED':
      return PdfSignatureValidationStatus.INVALID;
    case 'INDETERMINATE':
    case 'UNKNOWN':
      return PdfSignatureValidationStatus.INDETERMINATE;
    default:
      return PdfSignatureValidationStatus.NOT_SIGNED;
  }
};

const mapChainValidationStatus = (raw: string | null | undefined): IcpBrasilChainValidationStatus => {
  const normalized = (raw ?? '').toUpperCase().trim();

  switch (normalized) {
    case 'VALID':
    case 'OK':
    case 'PASSED':
    case 'SUCCESS':
      return IcpBrasilChainValidationStatus.VALID;
    case 'INVALID':
    case 'FAILED':
    case 'REVOKED':
      return IcpBrasilChainValidationStatus.REVOKED;
    case 'EXPIRED':
      return IcpBrasilChainValidationStatus.EXPIRED;
    default:
      return IcpBrasilChainValidationStatus.UNKNOWN;
  }
};
