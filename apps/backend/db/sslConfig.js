// TLS settings for the Postgres connection (used by db/connection.js and scripts/run-migrations.js).
//
// Verify the server certificate by default. Neon (and any managed Postgres) presents a publicly
// trusted certificate, so verification works out of the box; turning it off lets anyone on the
// network path impersonate the database and read or change everything.
//
// Note: a `sslmode=` in DATABASE_URL overrides this object (pg merges the URL over the options),
// so `?sslmode=require` already verified before this file existed. This makes the default the
// same whether or not the URL carries sslmode, instead of depending on a dashboard value.
//
// Emergency opt-out only (e.g. a provider with a self-signed certificate): DB_SSL_NO_VERIFY=1.
// `?sslmode=disable` in the URL still turns TLS off entirely for local Postgres.
const dbSsl = () => ({
  rejectUnauthorized: !['1', 'true'].includes(String(process.env.DB_SSL_NO_VERIFY || '').toLowerCase()),
});

module.exports = { dbSsl };
