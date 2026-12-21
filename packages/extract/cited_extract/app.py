"""HTTP API for the workspace. Run: uvicorn cited_extract.app:app

Privacy: request bodies are never logged or stored. Text sent here goes to the Claude
API for this one request and is not kept by this service.
"""
from __future__ import annotations

import os
from dataclasses import asdict
from typing import Any, Literal, Optional

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, model_validator

from . import llm
from .catalog import catalog
from .draft import DraftError, draft
from .llm import ModelError
from .prefill import Source, decode_pdf, prefill

MAX_TEXT_CHARS = 100_000
MAX_FILE_BYTES = 10 * 1024 * 1024
ORIGINS = [o.strip() for o in os.environ.get("CITED_ALLOWED_ORIGINS", "https://paarmids.github.io,http://localhost:5173").split(",") if o.strip()]


class FileIn(BaseModel):
    name: str = Field(max_length=200)
    media_type: Literal["application/pdf", "text/plain", "text/markdown"]
    data_base64: str = Field(max_length=MAX_FILE_BYTES * 4 // 3 + 4)


class PrefillIn(BaseModel):
    text: Optional[str] = Field(default=None, max_length=MAX_TEXT_CHARS)
    file: Optional[FileIn] = None
    input_ids: Optional[list[str]] = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def one_source(self) -> "PrefillIn":
        if (self.text is None or not self.text.strip()) == (self.file is None):
            raise ValueError("send either text or a file")
        return self


class DraftIn(BaseModel):
    document_id: str = Field(max_length=100)
    section_id: str = Field(max_length=100)
    answers: dict[str, Any] = Field(default_factory=dict)


def create_app(client: Any = None) -> FastAPI:
    app = FastAPI(title="Cited extract", docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["GET", "POST"], allow_headers=["content-type"])
    state: dict[str, Any] = {"client": client}

    def get_client() -> Any:
        if state["client"] is None:
            state["client"] = llm.default_client()
        return state["client"]

    @app.exception_handler(ModelError)
    async def model_error(_: Request, e: ModelError) -> JSONResponse:
        return JSONResponse({"detail": str(e)}, status_code=e.status)

    @app.get("/health")
    def health() -> dict:
        return {"ok": True, "model": llm.MODEL, "catalog_version": catalog().version, "rules_version": catalog().rules["rules_version"]}

    @app.post("/prefill")
    def post_prefill(body: PrefillIn) -> dict:
        cat = catalog()
        unknown = [i for i in body.input_ids or [] if i not in cat.extractable]
        if unknown:
            raise HTTPException(400, f"unknown inputs: {', '.join(unknown[:5])}")
        if body.file is None:
            source = Source(text=body.text)
        elif body.file.media_type == "application/pdf":
            try:
                source = Source(pdf_base64=decode_pdf(body.file.data_base64, MAX_FILE_BYTES), name=body.file.name)
            except ValueError as e:
                raise HTTPException(400, str(e)) from None
        else:
            import base64, binascii
            try:
                text = base64.b64decode(body.file.data_base64, validate=True).decode("utf-8")
            except (binascii.Error, UnicodeDecodeError):
                raise HTTPException(400, "the file is not UTF-8 text") from None
            if len(text) > MAX_TEXT_CHARS:
                raise HTTPException(400, "the file is too long")
            source = Source(text=text, name=body.file.name)
        r = prefill(get_client(), cat, source, body.input_ids)
        return {"proposals": [asdict(p) for p in r.proposals], "dropped": [asdict(d) for d in r.dropped], "model": r.model, "catalog_version": cat.version}

    @app.post("/draft-section")
    def post_draft(body: DraftIn) -> dict:
        try:
            r = draft(get_client(), catalog(), body.document_id, body.section_id, body.answers)
        except DraftError as e:
            raise HTTPException(400, str(e)) from None
        return {"paragraphs": r.paragraphs, "inputs_used": r.inputs_used, "model": r.model}

    return app


app = create_app()
