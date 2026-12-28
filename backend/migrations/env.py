import logging
from logging.config import fileConfig

from flask import current_app

from alembic import context

# this is the Alembic Config object, which provides
# access to the values within the .ini file in use.
config = context.config

# Interpret the config file for Python logging.
# This line sets up loggers basically.
fileConfig(config.config_file_name)
logger = logging.getLogger('alembic.env')


def get_engine():
    try:
        # this works with Flask-SQLAlchemy<3 and Alchemical
        return current_app.extensions['migrate'].db.get_engine()
    except (TypeError, AttributeError):
        # this works with Flask-SQLAlchemy>=3
        return current_app.extensions['migrate'].db.engine


def get_engine_url():
    try:
        return get_engine().url.render_as_string(hide_password=False).replace(
            '%', '%%')
    except AttributeError:
        return str(get_engine().url).replace('%', '%%')


# add your model's MetaData object here
# for 'autogenerate' support
# from myapp import mymodel
# target_metadata = mymodel.Base.metadata
config.set_main_option('sqlalchemy.url', get_engine_url())
target_db = current_app.extensions['migrate'].db

# other values from the config, defined by the needs of env.py,
# can be acquired:
# my_important_option = config.get_main_option("my_important_option")
# ... etc.


def get_metadata():
    if hasattr(target_db, 'metadatas'):
        return target_db.metadatas[None]
    return target_db.metadata


def run_migrations_offline():
    """Run migrations in 'offline' mode.

    This configures the context with just a URL
    and not an Engine, though an Engine is acceptable
    here as well.  By skipping the Engine creation
    we don't even need a DBAPI to be available.

    Calls to context.execute() here emit the given string to the
    script output.

    """
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url, target_metadata=get_metadata(), literal_binds=True
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online():
    """Run migrations in 'online' mode.

    In this scenario we need to create an Engine
    and associate a connection with the context.

    """

    # this callback is used to prevent an auto-migration from being generated
    # when there are no changes to the schema
    # reference: http://alembic.zzzcomputing.com/en/latest/cookbook.html
    def process_revision_directives(context, revision, directives):
        if getattr(config.cmd_opts, 'autogenerate', False):
            script = directives[0]
            if script.upgrade_ops.is_empty():
                directives[:] = []
                logger.info('No changes in schema detected.')

    conf_args = current_app.extensions['migrate'].configure_args
    if conf_args.get("process_revision_directives") is None:
        conf_args["process_revision_directives"] = process_revision_directives

    connectable = get_engine()

    with connectable.connect() as connection:
        if connection.dialect.name == "sqlite":
            _run_sqlite_migrations(connection, conf_args)
        else:
            context.configure(
                connection=connection,
                target_metadata=get_metadata(),
                **conf_args
            )
            with context.begin_transaction():
                context.run_migrations()


class MigrationIntegrityError(RuntimeError):
    """A migração criou violação de chave estrangeira que não existia antes. Nada foi gravado."""


def _pragma(connection, name: str):
    return connection.exec_driver_sql(f"PRAGMA {name}").scalar()


def _fk_violations(connection) -> set:
    return {tuple(row) for row in connection.exec_driver_sql("PRAGMA foreign_key_check").fetchall()}


def _run_sqlite_migrations(connection, conf_args) -> None:
    """SQLite: uma única transação para todas as revisões, com DDL e dados juntos.

    - foreign_keys fica OFF durante a migração: recriar uma tabela (batch) com FK ligada dispara
      ON DELETE CASCADE e apaga os dados dos filhos. PRAGMA foreign_keys só tem efeito fora de
      transação, por isso é desligado antes do BEGIN e verificado (lendo o valor).
    - isolation_level=None + BEGIN explícito: o sqlite3 do Python (3.12) não abre transação antes
      de DDL no modo padrão, então cada CREATE/DROP seria gravado na hora. Assim, um erro no meio
      desfaz tudo (rollback).
    - foreign_key_check antes do commit: violação NOVA aborta e desfaz.
    - No fim, FK religada e o isolamento do driver restaurado (a conexão volta para o pool).
    """
    raw = connection.connection.dbapi_connection
    previous_isolation = raw.isolation_level
    fk_before = _pragma(connection, "foreign_keys")
    committed = False
    try:
        connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
        if _pragma(connection, "foreign_keys") != 0:
            raise MigrationIntegrityError("Não foi possível desligar foreign_keys para a migração.")
        raw.isolation_level = None  # sem BEGIN implícito: o BEGIN abaixo é o único
        connection.exec_driver_sql("BEGIN")
        violations_before = _fk_violations(connection)

        context.configure(connection=connection, target_metadata=get_metadata(), **conf_args)
        context.run_migrations()

        new_violations = _fk_violations(connection) - violations_before
        if new_violations:
            raise MigrationIntegrityError(
                f"A migração criou {len(new_violations)} violação(ões) de chave estrangeira. Desfeita."
            )
        raw.commit()
        committed = True
    finally:
        if not committed:
            raw.rollback()
        raw.isolation_level = previous_isolation
        connection.exec_driver_sql(f"PRAGMA foreign_keys={1 if fk_before else 0}")


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
