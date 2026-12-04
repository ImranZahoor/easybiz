# Blood Bank

The `blood-bank` module: a vertical over `inventory` (blood units are stock) plus donor and transfusion workflows. `requires` `inventory` (+ references `patient`).

## Language

**Blood unit**:
A stocked `inventory` Item representing one collected unit, carrying blood group, component (whole/RBC/plasma/platelets), and expiry.
_Avoid_: Bag, sample (a bag is packaging; a sample is for testing)

**Donor**:
A Party/person who gives blood, with eligibility and donation history.
_Avoid_: Patient (a donor is not receiving care here)

**Donation**:
A recorded blood collection from a Donor, producing one or more Blood units.
_Avoid_: Collection (ambiguous with lab)

**Crossmatch**:
The compatibility test between a Blood unit and a recipient Patient before issue.
_Avoid_: Match, typing (typing is a different test)

**Transfusion**:
The recorded administration of an issued Blood unit to a recipient Patient.
_Avoid_: Issue (issue is releasing the unit from stock; transfusion is giving it)
