# Assets

The `assets` module: the fixed-asset and biomedical-equipment register. Distinct from `inventory` (assets are not stock-for-sale). Posts depreciation to `finance` and schedules maintenance via `scheduling`.

## Language

**Asset**:
A tracked fixed asset or piece of equipment (biomedical or general), with an identity, location, and value.
_Avoid_: Item (that is inventory stock), equipment (one kind of asset)

**Depreciation**:
The periodic reduction in an Asset's book value, posted to `finance`.
_Avoid_: Amortisation, write-down

**Maintenance**:
Scheduled or corrective servicing of an Asset, booked via `scheduling` (the Asset is a Resource with maintenance bookings).
_Avoid_: Service (ambiguous), repair (one kind of maintenance)
