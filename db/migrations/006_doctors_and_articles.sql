-- =====================================================================
-- Doctor accounts, and the articles they read.
-- =====================================================================
CREATE TABLE doctor_account (
  id             serial PRIMARY KEY,
  full_name      varchar(150) NOT NULL,
  email          varchar(200) NOT NULL,
  -- BMDC registration number, checked by an administrator before approval.
  bmdc_no        varchar(30)  NOT NULL,
  specialty_id   integer,
  password_hash  text NOT NULL,
  role           varchar(10) NOT NULL DEFAULT 'doctor'  CHECK (role IN ('doctor', 'admin')),
  status         varchar(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX doctor_account_email ON doctor_account (lower(email));

-- Only a hash of the token is stored, so a leaked table is not a set of logins.
CREATE TABLE doctor_session (
  token_hash  char(64) PRIMARY KEY,
  account_id  integer NOT NULL REFERENCES doctor_account (id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL
);

CREATE TABLE disease_article (
  id             serial PRIMARY KEY,
  -- No foreign key: migrations run before the seed loads `indication`.
  indication_id  integer NOT NULL,
  kind           varchar(12) NOT NULL DEFAULT 'article' CHECK (kind IN ('article', 'deep_study')),
  title          varchar(250) NOT NULL,
  body           text NOT NULL,
  -- Required: clinical text without a source cannot be checked by its reader.
  source         text NOT NULL,
  author         varchar(150) NOT NULL,
  is_published   boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX disease_article_indication ON disease_article (indication_id) WHERE is_published;
