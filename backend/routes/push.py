"""Lembretes por push: configuração, aparelhos, teste e avisos de cada atividade. Tudo com login e posse por user_id."""

from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required

from extensions import limiter
from models import Activity
from routes.planner_common import write_limit
from schemas import PushEndpointIn, PushSettingsIn, PushSubscribeIn, RemindersIn, parse_body
from services import push_service
from services.ownership import get_owned_by

bp = Blueprint("push", __name__, url_prefix="/api/v1/push")
TEST_LIMIT = "6 per minute"


def _me():
    return current_user._get_current_object()


def _device_json(device) -> dict:
    return {
        "id": device.id,
        "device_name": device.device_name,
        "created_at": device.created_at.isoformat() if device.created_at else None,
        "marca": push_service.endpoint_mark(device.endpoint),
    }


@bp.get("/config")
@login_required
def config():
    return jsonify(push_service.public_settings(_me()))


@bp.put("/settings")
@login_required
@write_limit
def settings():
    data = parse_body(PushSettingsIn)
    push_service.set_hide_content(_me(), data.hide_content)
    return jsonify(push_service.public_settings(_me()))


@bp.get("/devices")
@login_required
def list_devices():
    return jsonify([_device_json(d) for d in push_service.list_devices(current_user.id)])


@bp.post("/devices")
@login_required
@write_limit
def add_device():
    push_service.require_enabled()
    data = parse_body(PushSubscribeIn)
    device = push_service.register_device(
        _me(),
        endpoint=data.endpoint,
        p256dh=data.keys.p256dh,
        auth=data.keys.auth,
        timezone=data.timezone,
        device_name=data.device_name,
    )
    return jsonify(_device_json(device)), 201


@bp.delete("/devices/<int:device_id>")
@login_required
@write_limit
def remove_device(device_id: int):
    push_service.remove_device(current_user.id, device_id)
    return "", 204


@bp.post("/unsubscribe")
@login_required
@write_limit
def unsubscribe():
    """Chamado antes de sair da conta: remove só o aparelho deste navegador. Idempotente."""
    data = parse_body(PushEndpointIn)
    push_service.remove_endpoint(current_user.id, data.endpoint)
    return "", 204


@bp.post("/test")
@login_required
@limiter.limit(TEST_LIMIT, key_func=lambda: f"push-test:{current_user.id}")
def test_push():
    return jsonify(push_service.send_test(_me()))


@bp.get("/activities/<int:activity_id>/reminders")
@login_required
def get_reminders(activity_id: int):
    get_owned_by(Activity, current_user.id, activity_id)
    return jsonify({"leads": push_service.get_leads(current_user.id, activity_id)})


@bp.put("/activities/<int:activity_id>/reminders")
@login_required
@write_limit
def set_reminders(activity_id: int):
    data = parse_body(RemindersIn)
    leads = push_service.set_leads(_me(), activity_id, data.leads, data.timezone)
    return jsonify({"leads": leads})
