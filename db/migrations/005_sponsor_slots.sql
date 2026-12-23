-- =====================================================================
-- Branding slots: labelled advertising space on the directory pages.
--
-- Deliberately separate from brand.is_sponsored. A slot is a box beside the
-- content: it never changes the order of search results and no agent tool
-- reads it, so paid placement cannot leak into an answer or an eval run.
-- =====================================================================
CREATE TABLE sponsor_slot (
  id          serial PRIMARY KEY,
  placement   varchar(20) NOT NULL CHECK (placement IN ('home', 'disease', 'medicine')),
  -- No foreign key: migrations run before the seed loads `company`.
  company_id  integer,
  name        varchar(120) NOT NULL,
  headline    varchar(200) NOT NULL,
  logo_path   varchar(300) NOT NULL,
  link_url    varchar(500) NOT NULL,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- One live sponsor per placement, so a page never has to choose between two.
CREATE UNIQUE INDEX sponsor_slot_one_active ON sponsor_slot (placement) WHERE is_active;

INSERT INTO sponsor_slot (placement, company_id, name, headline, logo_path, link_url)
SELECT v.placement, 219, 'Renata PLC', v.headline, '/sponsors/renata.png', 'https://www.renata-ltd.com/'
  FROM (VALUES
    ('home',     'Medicines by Renata PLC'),
    ('disease',  'Renata brands listed for this condition'),
    ('medicine', 'Renata brands of this medicine')
  ) AS v(placement, headline);
