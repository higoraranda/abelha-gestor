BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

UPDATE saas_features
SET implemented=true,description='Pesquisa de estabelecimentos e sinais comerciais em fontes públicas.'
WHERE key='prospecting.smart_search';

COMMIT;
