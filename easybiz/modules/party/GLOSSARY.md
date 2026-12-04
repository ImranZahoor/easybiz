# Party

The `party` module: one contact identity for everyone the business deals with, so customer/supplier/payer details are never duplicated across modules. Other modules reference a Party by UUID and interpret it through a role.

## Language

**Party**:
A person or organisation the business deals with — name, contacts, address, tax id. One record regardless of how many roles it plays.
_Avoid_: Contact, account, entity (overloaded)

**Role**:
A capacity in which a Party acts: Customer, Supplier, or Payer. A Party may hold several.
_Avoid_: Type, category

**Customer** (role):
A Party that buys from us. Referenced by `sales`.
_Avoid_: Client, buyer

**Supplier** (role):
A Party that sells to us. Referenced by `inventory` purchasing.
_Avoid_: Vendor (acceptable alias), merchant

**Payer** (role):
A Party (panel/insurer/Sehat/welfare) that settles part of an Invoice for someone else. Referenced by `claims`.
_Avoid_: Sponsor, insurer (one kind of payer)

_Note:_ `patient` is a separate clinical identity (see the patient module); a Patient may link to a Party for billing but is not itself a Party.
