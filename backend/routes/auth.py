"""Rotas de autenticação: csrf, cadastro por convite, login, logout, perfil e senha."""

from flask import Blueprint, Response, current_app, jsonify, request, session
from flask_login import current_user, login_required, logout_user
from flask_wtf.csrf import generate_csrf

from errors import ApiError
from extensions import limiter
from schemas import (
    ChangePasswordSchema,
    LoginSchema,
    PasskeyLoginVerifySchema,
    PasskeyRegisterVerifySchema,
    PasswordOnlySchema,
    PasswordResetSchema,
    ProfileUpdateSchema,
    RegisterSchema,
    TwoFactorEnableSchema,
    TwoFactorLoginSchema,
    TwoFactorPasswordProofSchema,
    TwoFactorSetupSchema,
    parse_body,
)
from services import auth_service, passkey_service, password_reset_service, push_service, two_factor_service

bp = Blueprint("auth", __name__, url_prefix="/api/v1/auth")


def _current_user_obj():
    """Objeto User real (não o proxy do Flask-Login), para gravar alterações."""
    return current_user._get_current_object()


@bp.get("/csrf")
def csrf_token():
    """Token CSRF para enviar em X-CSRFToken nas escritas."""
    return jsonify(csrf_token=generate_csrf())


@bp.post("/register")
@limiter.limit("3 per minute")
def register():
    data = parse_body(RegisterSchema)
    user = auth_service.register_user(
        data.email, data.password, data.invite_code, data.first_name, data.last_name
    )
    auth_service.start_session(user)
    return jsonify(user.to_public_dict()), 201


@bp.post("/login")
@limiter.limit("5 per minute")
def login():
    data = parse_body(LoginSchema)
    user = auth_service.authenticate(data.email, data.password)
    if user.totp_enabled:
        # Senha correta não abre sessão: a etapa 2 (/login/2fa) abre.
        two_factor_service.start_pending(user)
        return jsonify({"two_factor_required": True}), 200
    auth_service.start_session(user)
    return jsonify(user.to_public_dict()), 200


@bp.post("/password-reset")
@limiter.limit("5 per minute")
def password_reset():
    """Público: troca a senha pelo link de redefinição. Não abre sessão: a pessoa entra depois."""
    data = parse_body(PasswordResetSchema)
    password_reset_service.use_link(data.token, data.new_password)
    return "", 204


@bp.get("/capabilities")
def capabilities():
    """Público: o que o servidor oferece agora (o front esconde o que não estiver disponível)."""
    try:
        passkey_service.relying_party()
        passkeys = True
    except ApiError:
        passkeys = False
    return jsonify({"passkeys": passkeys, "weather": bool(current_app.config.get("WEATHER_ENABLED", True))})


@bp.post("/login/2fa")
@limiter.limit("5 per minute")
def login_two_factor():
    data = parse_body(TwoFactorLoginSchema)
    user = two_factor_service.complete_login(data.code, data.recovery_code)
    return jsonify(user.to_public_dict()), 200


@bp.post("/2fa/setup")
@login_required
@limiter.limit("5 per minute")
def two_factor_setup():
    data = parse_body(TwoFactorSetupSchema)
    return jsonify(two_factor_service.start_setup(_current_user_obj(), data.password)), 200


@bp.post("/2fa/enable")
@login_required
@limiter.limit("10 per minute")
def two_factor_enable():
    data = parse_body(TwoFactorEnableSchema)
    user = _current_user_obj()
    codes = two_factor_service.enable(user, data.code)
    return jsonify({"recovery_codes": codes, "user": user.to_public_dict()}), 200


@bp.post("/2fa/disable")
@login_required
@limiter.limit("5 per minute")
def two_factor_disable():
    data = parse_body(TwoFactorPasswordProofSchema)
    user = _current_user_obj()
    two_factor_service.disable(user, data.password, data.code, data.recovery_code)
    return jsonify(user.to_public_dict()), 200


@bp.post("/2fa/recovery-codes/regenerate")
@login_required
@limiter.limit("5 per minute")
def two_factor_regenerate():
    data = parse_body(TwoFactorPasswordProofSchema)
    codes = two_factor_service.regenerate_recovery_codes(
        _current_user_obj(), data.password, data.code, data.recovery_code
    )
    return jsonify({"recovery_codes": codes}), 200


# --- Passkeys (WebAuthn): login sem senha. Cadastro e remoção pedem a senha ---


@bp.post("/passkeys/register/options")
@limiter.limit("10 per minute")
@login_required
def passkey_register_options():
    data = parse_body(PasswordOnlySchema)
    user = _current_user_obj()
    auth_service.check_current_password(user, data.password)
    return Response(passkey_service.registration_options(user), mimetype="application/json")


@bp.post("/passkeys/register/verify")
@limiter.limit("10 per minute")
@login_required
def passkey_register_verify():
    data = parse_body(PasskeyRegisterVerifySchema)
    passkey = passkey_service.register(_current_user_obj(), data.credential, data.name)
    return jsonify({"passkey": passkey_service.passkey_json(passkey)}), 201


@bp.get("/passkeys")
@login_required
def passkey_list():
    user = _current_user_obj()
    return jsonify({"passkeys": [passkey_service.passkey_json(p) for p in user.passkeys]}), 200


@bp.delete("/passkeys/<int:passkey_id>")
@limiter.limit("5 per minute")
@login_required
def passkey_delete(passkey_id: int):
    data = parse_body(PasswordOnlySchema)
    user = _current_user_obj()
    auth_service.check_current_password(user, data.password)
    passkey_service.delete(user, passkey_id)
    return "", 204


@bp.post("/login/passkey/options")
@limiter.limit("10 per minute")
def passkey_login_options():
    return Response(passkey_service.login_options(), mimetype="application/json")


@bp.post("/login/passkey/verify")
@limiter.limit("10 per minute")
def passkey_login_verify():
    data = parse_body(PasskeyLoginVerifySchema)
    user = passkey_service.login(data.credential)
    # Passkey não pede TOTP: descarta um 2FA pendente de senha anterior e abre a sessão como o login comum.
    session.pop(two_factor_service.PENDING_KEY, None)
    auth_service.start_session(user)
    return jsonify({"user": user.to_public_dict()}), 200


@bp.post("/logout")
@login_required
def logout():
    # Corpo opcional {"endpoint": ...}: o front envia o endereço de push deste navegador para remover o aparelho.
    data = request.get_json(silent=True) or {}
    if isinstance(data, dict) and data.get("endpoint"):
        push_service.remove_endpoint(current_user.id, data.get("endpoint"))
    logout_user()
    return "", 204


@bp.get("/me")
@login_required
def me():
    return jsonify(_current_user_obj().to_public_dict())


@bp.patch("/me")
@login_required
def update_me():
    data = parse_body(ProfileUpdateSchema)
    user = _current_user_obj()
    # Só o que veio no corpo: last_name null limpa o sobrenome.
    auth_service.update_profile(user, data.model_dump(exclude_unset=True))
    return jsonify(user.to_public_dict())


@bp.post("/change-password")
@login_required
@limiter.limit("5 per minute")
def change_password():
    data = parse_body(ChangePasswordSchema)
    auth_service.change_password(_current_user_obj(), data.current_password, data.new_password)
    return "", 204
