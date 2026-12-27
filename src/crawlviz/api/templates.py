"""Blueprint files: list, open, create, replace and delete them."""

import os

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from crawlviz.api.schemas import (
    DeleteTemplateReply,
    JsonObject,
    SaveTemplateReply,
    TemplateListReply,
)
from crawlviz.config import TEMPLATES_DIR, prepare_templates_dir
from crawlviz.config.blueprint_file import (
    load_blueprint_file,
    read_blueprint_document,
    save_blueprint_file,
)
from crawlviz.config.blueprint_schema import BlueprintSchemaError, validate_blueprint
from crawlviz.config.template_names import (
    TEMPLATE_SUFFIX,
    InvalidTemplateNameError,
    resolve_template_path,
)
from crawlviz.contracts import SchemaVersionError, StoredFormatError

router = APIRouter(prefix="/templates", tags=["templates"])

prepare_templates_dir()


def _path(name: str) -> str:
    """The blueprint file for ``name`` (suffix optional); 422 unless it is a plain name."""
    if not name.endswith(TEMPLATE_SUFFIX):
        name = name + TEMPLATE_SUFFIX
    try:
        return str(resolve_template_path(TEMPLATES_DIR, name))
    except InvalidTemplateNameError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


class TemplateBody(BaseModel):
    content: JsonObject


def _validated(content: JsonObject) -> JsonObject:
    try:
        blueprint: JsonObject = read_blueprint_document(content)
        validate_blueprint(blueprint)
    except (BlueprintSchemaError, SchemaVersionError, StoredFormatError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return blueprint


def _write_template(path: str, content: JsonObject) -> None:
    """Save a blueprint so a failed write never replaces the stored one."""
    save_blueprint_file(path, content)


@router.get("")
def list_templates() -> TemplateListReply:
    files = sorted(f for f in os.listdir(TEMPLATES_DIR) if f.endswith(".json"))
    return TemplateListReply(templates=files)


@router.get("/{name}")
def get_template(name: str) -> JsonObject:
    path = _path(name)
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="Template not found")
    try:
        blueprint: JsonObject = load_blueprint_file(path)
    except (SchemaVersionError, StoredFormatError) as exc:
        raise HTTPException(
            status_code=422, detail=f"The template {name} cannot be opened: {exc}"
        ) from exc
    return blueprint


@router.post("")
def create_template(name: str, body: TemplateBody) -> SaveTemplateReply:
    path = _path(name)
    if os.path.exists(path):
        raise HTTPException(status_code=409, detail="Template already exists")
    content = _validated(body.content)
    _write_template(path, content)
    return SaveTemplateReply(name=os.path.basename(path))


@router.put("/{name}")
def update_template(name: str, body: TemplateBody) -> SaveTemplateReply:
    path = _path(name)
    content = _validated(body.content)
    _write_template(path, content)
    return SaveTemplateReply(name=os.path.basename(path))


@router.delete("/{name}")
def delete_template(name: str) -> DeleteTemplateReply:
    path = _path(name)
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="Template not found")
    os.remove(path)
    return DeleteTemplateReply(deleted=os.path.basename(path))
