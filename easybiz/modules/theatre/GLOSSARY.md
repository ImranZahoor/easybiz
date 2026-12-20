# Theatre (OT)

The `theatre` module: operating-theatre workflow. Reuses `scheduling` for OT slot/resource booking and `inventory` for implants/consumables; `finance` for charges. References `patient` and the operating clinicians (`hr` Employees).

## Language

**Operation**:
A scheduled surgical procedure for a Patient, carrying the operation note and the team.
_Avoid_: Surgery (fine informally), case, procedure (ambiguous)

**Anaesthesia record**:
The anaesthetist's intra-operative record for an Operation.
_Avoid_: Anaesthesia note (fine), chart

**Surgical safety checklist**:
The pre/during/post checklist completed for an Operation (WHO-style).
_Avoid_: Checklist (ambiguous), timeout

**OT slot**:
The theatre's booked time, held as a `scheduling` Resource booking. Theatre does not own slot booking.
_Avoid_: Theatre schedule (that is scheduling's)
