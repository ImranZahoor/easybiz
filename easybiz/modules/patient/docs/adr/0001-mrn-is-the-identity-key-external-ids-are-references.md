# MRN is the patient identity key; CNIC and UPRS are external references, not keys

## Status

accepted

## Context & decision

A Patient is identified by a system-generated **MRN**, which is the value every other module references. Government-issued identifiers — **CNIC** and the Commission's **universal record number (UPRS)**, plus Sehat Card references — are stored as *optional, typed external identifiers* on the Patient, never as the primary key or the cross-module reference.

## Considered options

- **Use CNIC (or UPRS) as the primary/patient key** — rejected: CNIC is optional in reality (newborns, emergency/walk-in, missing documents), can change or be corrected, and may be shared erroneously; a universal id mandate can also be revised. Keying identity on an external, mutable, sometimes-absent number would break registration and make cross-module references fragile.

## Consequences

- The module can register a Patient with no CNIC/UPRS at all.
- External ids are searchable and link to Sehat/regulatory workflows, but changing one never changes the patient's identity or any module's references.
- Meeting a "universal patient id" mandate is additive (store another external id), not a schema change to the key.
