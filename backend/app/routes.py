from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Record
from app.schemas import RecordCreate, RecordRead, RecordUpdate

router = APIRouter(prefix="/api/client", tags=["client"])


def _get_or_404(db: Session, record_id: int) -> Record:
    record = db.get(Record, record_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Record not found")
    return record


@router.get("", response_model=list[RecordRead])
def list_records(db: Session = Depends(get_db)):
    return list(db.scalars(select(Record).order_by(Record.id)).all())


@router.get("/{record_id}", response_model=RecordRead)
def get_record(record_id: int, db: Session = Depends(get_db)):
    return _get_or_404(db, record_id)


@router.post("", response_model=RecordRead, status_code=status.HTTP_201_CREATED)
def create_record(payload: RecordCreate, db: Session = Depends(get_db)):
    record = Record(**payload.model_dump())
    try:
        db.add(record)
        db.commit()
        db.refresh(record)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(status_code=500, detail="Database error while creating record")
    return record


@router.put("/{record_id}", response_model=RecordRead)
def update_record(record_id: int, payload: RecordUpdate, db: Session = Depends(get_db)):
    record = _get_or_404(db, record_id)
    for key, value in payload.model_dump().items():
        setattr(record, key, value)
    try:
        db.commit()
        db.refresh(record)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(status_code=500, detail="Database error while updating record")
    return record


@router.delete(
    "/{record_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
def delete_record(record_id: int, db: Session = Depends(get_db)):
    record = _get_or_404(db, record_id)
    try:
        db.delete(record)
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(status_code=500, detail="Database error while deleting record")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
