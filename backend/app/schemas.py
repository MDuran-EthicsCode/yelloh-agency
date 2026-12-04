from datetime import date as date_type
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

RequiredText = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=255),
]

# PostgreSQL INTEGER range; strict mode rejects booleans and numeric strings.
Int32 = Annotated[int, Field(strict=True, ge=-2147483648, le=2147483647)]


class RecordBase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: RequiredText
    birthdate: date_type
    nationality: RequiredText
    age: Int32


class RecordCreate(RecordBase):
    pass


class RecordUpdate(RecordBase):
    """Full replacement: all required fields must be provided."""


class RecordRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    birthdate: date_type
    nationality: str
    age: int
