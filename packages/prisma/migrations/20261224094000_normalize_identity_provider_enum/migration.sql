-- Safely normalize legacy IdentityProvider enum values ('DOCUMENSO' -> 'BCHATSIGN')
-- without data loss on existing databases, and no-op on fresh databases.
DO $$
DECLARE
  has_documenso boolean;
  current_default text;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public'
      AND t.typname = 'IdentityProvider'
      AND e.enumlabel = 'DOCUMENSO'
  ) INTO has_documenso;

  SELECT column_default
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'User'
    AND column_name = 'identityProvider'
  INTO current_default;

  IF has_documenso THEN
    CREATE TYPE "public"."IdentityProvider_new" AS ENUM ('BCHATSIGN', 'GOOGLE', 'OIDC');

    ALTER TABLE "public"."User"
      ALTER COLUMN "identityProvider" DROP DEFAULT;

    ALTER TABLE "public"."User"
      ALTER COLUMN "identityProvider" TYPE "public"."IdentityProvider_new"
      USING (
        CASE
          WHEN "identityProvider"::text = 'DOCUMENSO' THEN 'BCHATSIGN'
          ELSE "identityProvider"::text
        END::"public"."IdentityProvider_new"
      );

    ALTER TYPE "public"."IdentityProvider" RENAME TO "IdentityProvider_old";
    ALTER TYPE "public"."IdentityProvider_new" RENAME TO "IdentityProvider";
    DROP TYPE "public"."IdentityProvider_old";

    ALTER TABLE "public"."User"
      ALTER COLUMN "identityProvider" SET DEFAULT 'BCHATSIGN'::"public"."IdentityProvider";
  ELSIF current_default IS DISTINCT FROM '''BCHATSIGN''::"IdentityProvider"' THEN
    ALTER TABLE "public"."User"
      ALTER COLUMN "identityProvider" SET DEFAULT 'BCHATSIGN'::"public"."IdentityProvider";
  END IF;
END $$;
