import { useMemo, useState } from 'react'
import {
  Alert,
  Button,
  Checkbox,
  DataGrid,
  DialogFooter,
  Field,
  Input,
  PageLayout,
  SectionHeading,
  Select,
  SidePanel,
  StatusChip,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import type { ChecklistTemplateItemOut, ChecklistTemplateOut, ChecklistTrigger } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import {
  useAddTemplateItem,
  useChecklistTemplates,
  useCreateChecklistTemplate,
  useRemoveTemplateItem,
  useUpdateChecklistTemplate,
} from './checklistAdmin'
import { CHECKLIST_TRIGGER_OPTIONS, sortItems, triggerLabel } from './checklistForm'

type TemplatePanel = { mode: 'add' } | { mode: 'edit'; template: ChecklistTemplateOut } | null

interface TemplateForm {
  name: string
  trigger: ChecklistTrigger
  isActive: boolean
}

interface ItemForm {
  label: string
  assigneeRole: string
  order: string
}

const EMPTY_TEMPLATE: TemplateForm = { name: '', trigger: 'onboarding', isActive: true }

/**
 * Checklist templates (HR settings): a roster of onboarding/offboarding templates with item counts;
 * selecting one lists its ordered items (each with an assignee role) below. Add/edit a template in a
 * SidePanel, add an item in a SidePanel, remove an item with a two-step confirm. Items are add/remove
 * only — the API has no item edit or reorder, and running checklists against employees is a later unit.
 */
export function ChecklistTemplates() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('hr.checklist.manage')

  const { data: templatesData, isLoading, refetch } = useChecklistTemplates()
  const createTemplate = useCreateChecklistTemplate()
  const updateTemplate = useUpdateChecklistTemplate()
  const addItem = useAddTemplateItem()
  const removeItem = useRemoveTemplateItem()

  const templates = templatesData ?? []

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [templatePanel, setTemplatePanel] = useState<TemplatePanel>(null)
  const [templateForm, setTemplateForm] = useState<TemplateForm>(EMPTY_TEMPLATE)
  const [itemPanelOpen, setItemPanelOpen] = useState(false)
  const [itemForm, setItemForm] = useState<ItemForm>({ label: '', assigneeRole: '', order: '0' })
  const [removingItemId, setRemovingItemId] = useState<string | null>(null)

  // Fall back to the first template so the items detail is always populated (no "pick one" state).
  const selected = useMemo(
    () => templates.find((template) => template.id === selectedId) ?? templates[0] ?? null,
    [templates, selectedId],
  )
  const selectedItems = useMemo(() => (selected ? sortItems(selected.items) : []), [selected])

  function openAddTemplate() {
    setTemplateForm(EMPTY_TEMPLATE)
    setTemplatePanel({ mode: 'add' })
  }

  function openEditTemplate(template: ChecklistTemplateOut) {
    setTemplateForm({ name: template.name, trigger: template.trigger, isActive: template.is_active })
    setTemplatePanel({ mode: 'edit', template })
  }

  const isEditTemplate = templatePanel?.mode === 'edit'
  const canSubmitTemplate = templateForm.name.trim().length > 0
  const templatePending = createTemplate.isPending || updateTemplate.isPending

  async function handleSubmitTemplate() {
    if (!templatePanel || !canSubmitTemplate) return
    try {
      if (templatePanel.mode === 'edit') {
        await updateTemplate.mutateAsync({
          templateId: templatePanel.template.id,
          data: { name: templateForm.name.trim(), trigger: templateForm.trigger, is_active: templateForm.isActive },
        })
      } else {
        await createTemplate.mutateAsync({ data: { name: templateForm.name.trim(), trigger: templateForm.trigger } })
      }
    } catch (error) {
      handleMutationError(error, isEditTemplate ? "Couldn't update template" : "Couldn't add template")
      return
    }
    await refetch()
    toast.success(isEditTemplate ? 'Template updated' : 'Template added')
    setTemplatePanel(null)
  }

  function openAddItem() {
    setItemForm({ label: '', assigneeRole: '', order: String(selectedItems.length) })
    setItemPanelOpen(true)
  }

  const canSubmitItem = itemForm.label.trim().length > 0

  async function handleAddItem() {
    if (!selected || !canSubmitItem) return
    const order = Number.parseInt(itemForm.order, 10)
    try {
      await addItem.mutateAsync({
        templateId: selected.id,
        data: {
          label: itemForm.label.trim(),
          assignee_role: itemForm.assigneeRole.trim(),
          order: Number.isFinite(order) ? order : selectedItems.length,
        },
      })
    } catch (error) {
      handleMutationError(error, "Couldn't add item")
      return
    }
    await refetch()
    toast.success('Item added')
    setItemPanelOpen(false)
  }

  async function handleRemoveItem(item: ChecklistTemplateItemOut) {
    try {
      await removeItem.mutateAsync({ templateId: item.template_id, itemId: item.id })
    } catch (error) {
      handleMutationError(error, "Couldn't remove item")
      return
    }
    await refetch()
    toast.success('Item removed')
    setRemovingItemId(null)
  }

  const columns = useMemo<DataGridColumn<ChecklistTemplateOut>[]>(
    () => [
      {
        id: 'name',
        header: 'Template',
        filter: 'text',
        filterValue: (template) => template.name,
        cell: (template) => <span className="font-semibold text-ink">{template.name}</span>,
      },
      {
        id: 'trigger',
        header: 'Trigger',
        filter: 'select',
        filterValue: (template) => triggerLabel(template.trigger),
        cell: (template) => triggerLabel(template.trigger),
      },
      { id: 'items', header: 'Items', align: 'right', mono: true, cell: (template) => template.items.length },
      {
        id: 'status',
        header: 'Status',
        filter: 'select',
        filterValue: (template) => (template.is_active ? 'Active' : 'Inactive'),
        cell: (template) => <StatusChip status={template.is_active ? 'active' : 'inactive'} />,
      },
      {
        id: 'actions',
        header: '',
        align: 'right',
        cell: (template) =>
          canManage ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={(event) => {
                event.stopPropagation() // edit the template; don't also re-select the row
                openEditTemplate(template)
              }}
            >
              Edit
            </Button>
          ) : null,
      },
    ],
    [canManage],
  )

  return (
    <PageLayout breadcrumb={['HR settings', 'Checklist templates']} title="Checklist templates" count={templates.length}>
      <DataGrid
        columns={columns}
        rows={templates}
        rowKey={(template) => template.id}
        loading={isLoading}
        onRowClick={(template) => setSelectedId(template.id)}
        activeRowKey={selected?.id}
        searchPlaceholder="Filter by name"
        actions={canManage ? <Button onClick={openAddTemplate}>Add template</Button> : undefined}
        pageSize={12}
        emptyLabel="No checklist templates yet"
      />

      {selected && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <SectionHeading>{selected.name} · items</SectionHeading>
            {canManage && <Button onClick={openAddItem}>Add item</Button>}
          </div>

          {selectedItems.length === 0 ? (
            <Alert variant="info">No items yet. Add the first step of this checklist.</Alert>
          ) : (
            <ol className="flex flex-col gap-2">
              {selectedItems.map((item, index) => (
                <li key={item.id} className="flex items-center gap-3 rounded-md border border-line bg-surface px-3 py-2">
                  <span className="w-6 shrink-0 text-right font-mono text-small text-muted">{index + 1}</span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-body text-ink">{item.label}</span>
                    {item.assignee_role && <span className="text-small text-muted">Assigned to {item.assignee_role}</span>}
                  </div>
                  {canManage &&
                    (removingItemId === item.id ? (
                      <div className="flex shrink-0 gap-2">
                        <Button variant="danger" size="sm" loading={removeItem.isPending} onClick={() => void handleRemoveItem(item)}>
                          Remove
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setRemovingItemId(null)}>
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button variant="ghost" size="sm" onClick={() => setRemovingItemId(item.id)}>
                        Remove…
                      </Button>
                    ))}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      <SidePanel
        open={templatePanel !== null}
        onOpenChange={(open) => !open && setTemplatePanel(null)}
        title={isEditTemplate ? 'Edit template' : 'Add template'}
        onConfirm={() => void handleSubmitTemplate()}
        footer={
          <DialogFooter
            primaryLabel={isEditTemplate ? 'Save' : 'Add template'}
            onCancel={() => setTemplatePanel(null)}
            onPrimary={() => void handleSubmitTemplate()}
            primaryLoading={templatePending}
            primaryDisabled={!canSubmitTemplate}
          />
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Name">
            <Input value={templateForm.name} onChange={(event) => setTemplateForm((prev) => ({ ...prev, name: event.target.value }))} />
          </Field>
          <Field label="Trigger">
            <Select
              aria-label="Trigger"
              options={CHECKLIST_TRIGGER_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
              value={templateForm.trigger}
              onValueChange={(value) => setTemplateForm((prev) => ({ ...prev, trigger: value as ChecklistTrigger }))}
            />
          </Field>
          {isEditTemplate && (
            <Checkbox
              label="Active"
              checked={templateForm.isActive}
              onCheckedChange={(checked) => setTemplateForm((prev) => ({ ...prev, isActive: checked === true }))}
            />
          )}
        </div>
      </SidePanel>

      <SidePanel
        open={itemPanelOpen}
        onOpenChange={setItemPanelOpen}
        eyebrow={selected ? selected.name : undefined}
        title="Add item"
        onConfirm={() => void handleAddItem()}
        footer={
          <DialogFooter
            primaryLabel="Add item"
            onCancel={() => setItemPanelOpen(false)}
            onPrimary={() => void handleAddItem()}
            primaryLoading={addItem.isPending}
            primaryDisabled={!canSubmitItem}
          />
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Task">
            <Input value={itemForm.label} onChange={(event) => setItemForm((prev) => ({ ...prev, label: event.target.value }))} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Assigned role" help="Who owns this step, e.g. HR or IT.">
              <Input value={itemForm.assigneeRole} onChange={(event) => setItemForm((prev) => ({ ...prev, assigneeRole: event.target.value }))} />
            </Field>
            <Field label="Order">
              <Input
                type="number"
                min={0}
                inputMode="numeric"
                value={itemForm.order}
                onChange={(event) => setItemForm((prev) => ({ ...prev, order: event.target.value }))}
              />
            </Field>
          </div>
        </div>
      </SidePanel>
    </PageLayout>
  )
}
