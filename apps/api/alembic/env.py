import os

from alembic import context
from sqlalchemy import create_engine
from sqlalchemy.pool import NullPool

engine = create_engine(os.environ["MIGRATION_DATABASE_URL"], poolclass=NullPool, hide_parameters=True)
with engine.connect() as connection:
    version_schema = "operix" if os.environ.get("OPERIX_HOSTED_DATABASE") == "true" else "public"
    context.configure(connection=connection, transactional_ddl=True, version_table_schema=version_schema)
    with context.begin_transaction():
        context.run_migrations()
