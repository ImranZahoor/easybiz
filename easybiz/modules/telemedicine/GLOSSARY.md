# Telemedicine

The `telemedicine` module: a thin extension letting an OPD Visit happen remotely. Adds a video session via a pluggable provider adapter; booking via `scheduling`, clinical record stays in `hospital-opd`.

## Language

**Video session**:
The remote audio/video encounter attached to a Visit, run through a pluggable video-provider adapter.
_Avoid_: Call, meeting

**Remote Visit**:
An OPD Visit conducted via a Video session rather than in person — the same clinical record, different modality.
_Avoid_: Teleconsult (fine informally), online appointment
