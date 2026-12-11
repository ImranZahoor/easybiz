# Inventory

The `inventory` module: generic items and stock, with purchasing in and issuing out. Reused by every vertical that holds stock (pharmacy, store, restaurant, hospital central stores). Knows nothing of medicine or food specifically — those are attributes verticals add.

## Language

**Item**:
A sellable thing with a unit of measure, of type **goods** (stock-tracked) or **service** (no stock — e.g. a lab test or imaging study). Verticals extend it with their own attributes (e.g. pharmacy adds drug fields). Stock/Batch concepts apply only to goods.
_Avoid_: Product, SKU, medicine (vertical words)

**Batch** (lot):
A quantity of an Item sharing an identity and an expiry/production date.
_Avoid_: Lot (acceptable alias), consignment

**Stock**:
Quantity of an Item (optionally by Batch) on hand at a location.
_Avoid_: Inventory (that is the whole module), balance

**Purchase order**:
A request to a Supplier to supply Items (purchase-in intent).
_Avoid_: PO (fine informally), requisition

**Goods receipt**:
The recording of Items received against a purchase, creating/increasing Stock and a supplier bill (→ finance AP).
_Avoid_: GRN (fine informally), delivery

**Issue**:
Stock going out other than a sale — consumption, transfer, wastage (purchase-out).
_Avoid_: Dispense (that is a pharmacy sale), release
