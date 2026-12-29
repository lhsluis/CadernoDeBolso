"""Comandos administrativos via terminal. Nunca viram rota pública.

    flask invite create [--count N] [--minutes M]
    flask user promote <email> [--revoke]
    flask user disable-2fa <email>
    flask user reset-password <email> [--yes]
    flask user count
"""

import click
from flask import Flask
from flask.cli import AppGroup
from sqlalchemy import func, select

from extensions import db
from models import User
from services import auth_service, invite_service, password_reset_service, two_factor_service

invite_cli = AppGroup("invite", help="Convites de cadastro.")
user_cli = AppGroup("user", help="Usuários e permissões de administrador.")


@invite_cli.command("create")
@click.option("--count", default=1, show_default=True, type=click.IntRange(1, 20), help="Quantos convites gerar.")
@click.option(
    "--minutes",
    default=30,
    show_default=True,
    type=click.IntRange(5, 10080),
    help="Validade de cada convite, em minutos.",
)
def invite_create(count: int, minutes: int) -> None:
    """Gera códigos de convite de uso único (bootstrap ou uso em produção)."""
    invites = invite_service.create_invites(None, count, minutes)
    for invite in invites:
        click.echo(invite.code)
    click.echo(f"{len(invites)} convite(s) criado(s), válido(s) por {minutes} min.")


@user_cli.command("count")
def user_count() -> None:
    """Imprime só o número de usuários cadastrados (usado pelo start.ps1)."""
    click.echo(db.session.scalar(select(func.count(User.id))))


@user_cli.command("disable-2fa")
@click.argument("email")
def user_disable_2fa(email: str) -> None:
    """Desativa a verificação em duas etapas de um usuário (ex.: após trocar a SECRET_KEY). Não pede senha nem código."""
    user = db.session.scalar(select(User).where(User.email == email.strip().lower()))
    if user is None:
        raise click.ClickException("Usuário não encontrado.")
    if two_factor_service.force_disable(user):
        click.echo(f"2FA desativado para {user.email}. O usuário pode ativá-lo de novo no Perfil.")
    else:
        click.echo(f"{user.email} não tinha 2FA ativo.")


@user_cli.command("reset-password")
@click.argument("email")
@click.option("--yes", is_flag=True, help="Não pede confirmação (uso automático).")
def user_reset_password(email: str, yes: bool) -> None:
    """Redefine a senha de quem a esqueceu: gera uma senha temporária (mostrada uma vez), encerra as sessões
    e obriga a troca no próximo acesso. A senha temporária vale 24 horas. Não altera 2FA nem passkeys."""
    user = db.session.scalar(select(User).where(User.email == email.strip().lower()))
    if user is None:
        raise click.ClickException("Usuário não encontrado.")
    if not yes:
        click.confirm(
            f"Redefinir a senha de {user.email}? As sessões dela serão encerradas.",
            default=False,
            abort=True,
        )
    temporaria = auth_service.reset_password_by_admin(user)
    click.echo(f"Senha temporária de {user.email}: {temporaria}")
    click.echo("Mostrada só agora. Entregue ao usuário por um canal seguro.")
    click.echo("Válida por 24 horas. No próximo acesso, o usuário escolhe uma senha nova.")
    click.echo("Sessões encerradas. Verificação em duas etapas e passkeys não foram alteradas.")


@user_cli.command("promote")
@click.argument("email")
@click.option("--revoke", is_flag=True, help="Remove o acesso de administrador.")
def user_promote(email: str, revoke: bool) -> None:
    """Promove um usuário a administrador (ou revoga com --revoke)."""
    user = db.session.scalar(select(User).where(User.email == email.strip().lower()))
    if user is None:
        raise click.ClickException("Usuário não encontrado.")

    if revoke:
        user.is_admin = False
        db.session.commit()
        expired = invite_service.expire_pending_for(user.id)
        links = password_reset_service.revoke_links_of_admin(user.id)
        click.echo(
            f"Acesso de admin removido de {user.email}. "
            f"{expired} convite(s) pendente(s) criado(s) por ele foram expirados. "
            f"{links} link(s) de redefinição pendente(s) criado(s) por ele foram apagados."
        )
        return

    user.is_admin = True
    db.session.commit()
    click.echo(f"{user.email} agora é administrador.")


lembretes_cli = AppGroup("lembretes", help="Lembretes e sino de notificações.")


@lembretes_cli.command("processar")
@click.option("--agora", default=None, help="Instante ISO 8601 (ex.: 2027-03-10T16:00:00+00:00). Padrão: agora. Para testes.")
def processar_lembretes(agora):
    """Roda uma volta do agendador (avisos vencidos: sino e push). Com o servidor no ar, a trava evita duplicidade."""
    import os
    from datetime import datetime, timezone

    from services import push_service, reminder_scheduler

    instante = None
    if agora:
        try:
            instante = datetime.fromisoformat(agora)
        except ValueError:
            raise click.BadParameter("use o formato ISO 8601, ex.: 2027-03-10T16:00:00+00:00", param_hint="--agora") from None
        if instante.tzinfo is None:
            instante = instante.replace(tzinfo=timezone.utc)
    dono = f"cli-{os.getpid()}"
    try:
        resultado = reminder_scheduler.tick(dono, now=instante)
    finally:
        push_service.unlock(dono)  # o comando não deixa a trava presa: a próxima volta (ou o servidor) segue logo
    if resultado is None:
        click.echo("Outro processo está com o agendador (trava ocupada). Nada foi feito.")
        return
    click.echo(" ".join(f"{k}={v}" for k, v in resultado.items() if v))


def register_cli(app: Flask) -> None:
    """Registra os grupos de comandos no `flask`."""
    app.cli.add_command(invite_cli)
    app.cli.add_command(user_cli)
    app.cli.add_command(lembretes_cli)
