import { useMemo, useState } from 'react'
import {
  Button,
  Card,
  Checkbox,
  Field,
  Input,
  PageLayout,
  Select,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TextArea,
  useToast,
} from '@easybiz/ui'
import {
  useEasybizCoreNotificationsApiCreateSchedule,
  useEasybizCoreNotificationsApiCreateWebhook,
  useEasybizCoreNotificationsApiDeleteSchedule,
  useEasybizCoreNotificationsApiDeleteTemplate,
  useEasybizCoreNotificationsApiDeleteWebhook,
  useEasybizCoreNotificationsApiGetTimezone,
  useEasybizCoreNotificationsApiKindsCatalog,
  useEasybizCoreNotificationsApiListChannels,
  useEasybizCoreNotificationsApiListSchedules,
  useEasybizCoreNotificationsApiListTemplates,
  useEasybizCoreNotificationsApiListWebhooks,
  useEasybizCoreNotificationsApiSetChannel,
  useEasybizCoreNotificationsApiSetTemplate,
  useEasybizCoreNotificationsApiSetTimezone,
  type ScheduleOut,
  type TemplateOut,
} from '@easybiz/api-client'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'

interface EmailForm {
  is_enabled: boolean
  host: string
  port: string
  from_addr: string
  username: string
  use_tls: boolean
  secret: string
}

const EMPTY_EMAIL: EmailForm = {
  is_enabled: false,
  host: '',
  port: '',
  from_addr: '',
  username: '',
  use_tls: true,
  secret: '',
}

/** Company → Notifications: per-tenant channel configuration + template overrides (gated by
 *  core.notification.manage; the nav entry only appears for holders). */
export function NotificationsAdmin() {
  const toast = useToast()
  const handleError = useMutationErrorHandler()
  const channels = useEasybizCoreNotificationsApiListChannels()
  const templates = useEasybizCoreNotificationsApiListTemplates()
  const setChannel = useEasybizCoreNotificationsApiSetChannel()
  const setTemplate = useEasybizCoreNotificationsApiSetTemplate()
  const deleteTemplate = useEasybizCoreNotificationsApiDeleteTemplate()
  const webhooks = useEasybizCoreNotificationsApiListWebhooks()
  const kindsCatalog = useEasybizCoreNotificationsApiKindsCatalog()
  const createWebhook = useEasybizCoreNotificationsApiCreateWebhook()
  const deleteWebhook = useEasybizCoreNotificationsApiDeleteWebhook()
  const schedules = useEasybizCoreNotificationsApiListSchedules()
  const createSchedule = useEasybizCoreNotificationsApiCreateSchedule()
  const deleteSchedule = useEasybizCoreNotificationsApiDeleteSchedule()
  const tz = useEasybizCoreNotificationsApiGetTimezone()
  const setTimezone = useEasybizCoreNotificationsApiSetTimezone()

  const [whUrl, setWhUrl] = useState('')
  const [whSecret, setWhSecret] = useState('')
  const [whKinds, setWhKinds] = useState<string[]>([])

  const kinds = kindsCatalog.data?.kinds ?? []
  const [tzValue, setTzValue] = useState<string | null>(null)
  const timezone = tzValue ?? tz.data?.timezone ?? 'UTC'
  const [schKind, setSchKind] = useState('')
  const [schFreq, setSchFreq] = useState('daily')
  const [schHour, setSchHour] = useState('9')
  const [schRecip, setSchRecip] = useState('all')
  const [schRole, setSchRole] = useState('')
  const [schWeekday, setSchWeekday] = useState('0')
  const [schDay, setSchDay] = useState('1')

  const stored = useMemo(() => (channels.data ?? []).find((c) => c.channel === 'email'), [channels.data])
  const [email, setEmail] = useState<EmailForm | null>(null)
  const form = email ?? {
    ...EMPTY_EMAIL,
    is_enabled: stored?.is_enabled ?? false,
    host: (stored?.config?.host as string) ?? '',
    port: String((stored?.config?.port as number | undefined) ?? ''),
    from_addr: (stored?.config?.from_addr as string) ?? '',
    username: (stored?.config?.username as string) ?? '',
    use_tls: (stored?.config?.use_tls as boolean | undefined) ?? true,
  }

  const [edits, setEdits] = useState<Record<string, { subject: string; body: string; html_body: string }>>({})

  if (channels.isLoading || templates.isLoading) {
    return (
      <div className="flex justify-center p-10">
        <Spinner size="lg" label="Loading" />
      </div>
    )
  }

  function setField<K extends keyof EmailForm>(key: K, value: EmailForm[K]) {
    setEmail({ ...form, [key]: value })
  }

  function saveEmail() {
    // Spread the stored config so keys the form doesn't model are preserved, not reset.
    const config: Record<string, unknown> = {
      ...(stored?.config ?? {}),
      host: form.host,
      from_addr: form.from_addr,
      username: form.username,
      use_tls: form.use_tls,
    }
    if (form.port) config.port = Number(form.port)
    const data: { is_enabled: boolean; config: Record<string, unknown>; secret?: string } = {
      is_enabled: form.is_enabled,
      config,
    }
    // Only send the secret when the admin typed one — an empty field preserves the stored secret.
    if (form.secret) data.secret = form.secret
    setChannel.mutate(
      { channel: 'email', data },
      {
        onSuccess: () => {
          toast.success('Email channel saved')
          channels.refetch()
          setEmail((e) => (e ? { ...e, secret: '' } : e))
        },
        onError: (err) => handleError(err, "Couldn't save the email channel"),
      },
    )
  }

  function templateKey(t: TemplateOut) {
    return `${t.kind}:${t.channel}`
  }

  function templateValue(t: TemplateOut) {
    return edits[templateKey(t)] ?? { subject: t.subject, body: t.body, html_body: t.html_body ?? '' }
  }

  function saveTemplate(t: TemplateOut) {
    const value = templateValue(t)
    setTemplate.mutate(
      { kind: t.kind, channel: t.channel, data: value },
      {
        onSuccess: () => {
          toast.success('Template saved')
          templates.refetch()
        },
        onError: (err) => handleError(err, "Couldn't save the template"),
      },
    )
  }

  function toggleWhKind(key: string, on: boolean) {
    setWhKinds((prev) => (on ? [...prev, key] : prev.filter((k) => k !== key)))
  }

  function addWebhook() {
    createWebhook.mutate(
      { data: { url: whUrl, kinds: whKinds, is_active: true, secret: whSecret || undefined } },
      {
        onSuccess: () => {
          toast.success('Webhook added')
          setWhUrl('')
          setWhSecret('')
          setWhKinds([])
          webhooks.refetch()
        },
        onError: (err) => handleError(err, "Couldn't add the webhook"),
      },
    )
  }

  function removeWebhook(id: string) {
    deleteWebhook.mutate(
      { webhookId: id },
      { onSuccess: () => webhooks.refetch(), onError: (err) => handleError(err, "Couldn't delete the webhook") },
    )
  }

  function saveTimezone() {
    setTimezone.mutate(
      { data: { timezone } },
      {
        onSuccess: () => {
          toast.success('Timezone saved')
          tz.refetch()
        },
        onError: (err) => handleError(err, "Couldn't save the timezone"),
      },
    )
  }

  function addSchedule() {
    const kind = schKind || kinds[0]?.key || ''
    createSchedule.mutate(
      {
        data: {
          kind,
          recipients: schRecip === 'role' ? { type: 'role', role: schRole } : { type: 'all' },
          context: {},
          frequency: schFreq,
          hour: Number(schHour) || 0,
          weekday: schFreq === 'weekly' ? Number(schWeekday) : null,
          day: schFreq === 'monthly' ? Number(schDay) : null,
          is_active: true,
        },
      },
      {
        onSuccess: () => {
          toast.success('Schedule added')
          setSchRole('')
          schedules.refetch()
        },
        onError: (err) => handleError(err, "Couldn't add the schedule"),
      },
    )
  }

  function removeSchedule(id: string) {
    deleteSchedule.mutate(
      { scheduleId: id },
      { onSuccess: () => schedules.refetch(), onError: (err) => handleError(err, "Couldn't delete the schedule") },
    )
  }

  function scheduleSummary(s: ScheduleOut) {
    const when =
      s.frequency === 'weekly'
        ? `weekly (day ${s.weekday}) · ${String(s.hour).padStart(2, '0')}:00`
        : s.frequency === 'monthly'
          ? `monthly (day ${s.day}) · ${String(s.hour).padStart(2, '0')}:00`
          : `daily · ${String(s.hour).padStart(2, '0')}:00`
    const who = s.recipients.type === 'role' ? `role: ${s.recipients.role}` : 'all members'
    return `${when} · ${who}`
  }

  function resetTemplate(t: TemplateOut) {
    deleteTemplate.mutate(
      { kind: t.kind, channel: t.channel },
      {
        onSuccess: () => {
          setEdits((e) => {
            const next = { ...e }
            delete next[templateKey(t)]
            return next
          })
          templates.refetch()
        },
        onError: (err) => handleError(err, "Couldn't reset the template"),
      },
    )
  }

  return (
    <PageLayout breadcrumb={['Company', 'Notifications']} title="Notifications">
      <Tabs defaultValue="channels" className="flex flex-col gap-6">
        <TabsList aria-label="Notification settings">
          <TabsTrigger value="channels">Channels</TabsTrigger>
          <TabsTrigger value="templates">Templates</TabsTrigger>
          <TabsTrigger value="webhooks">Webhooks</TabsTrigger>
          <TabsTrigger value="schedules">Schedules</TabsTrigger>
        </TabsList>

        <TabsContent value="channels">
        <Card title="Email channel">
          <div className="flex flex-col gap-4">
            <Checkbox
              label="Enable email"
              checked={form.is_enabled}
              onCheckedChange={(c) => setField('is_enabled', c === true)}
            />
            <Checkbox
              label="Use TLS"
              checked={form.use_tls}
              onCheckedChange={(c) => setField('use_tls', c === true)}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="SMTP host">
                <Input value={form.host} onChange={(e) => setField('host', e.target.value)} />
              </Field>
              <Field label="Port">
                <Input value={form.port} onChange={(e) => setField('port', e.target.value)} />
              </Field>
              <Field label="From address">
                <Input value={form.from_addr} onChange={(e) => setField('from_addr', e.target.value)} />
              </Field>
              <Field label="Username">
                <Input value={form.username} onChange={(e) => setField('username', e.target.value)} />
              </Field>
            </div>
            <Field label="Password / API key" help={stored?.secret_configured ? 'A secret is configured. Leave blank to keep it.' : 'Not set.'}>
              <Input
                type="password"
                value={form.secret}
                placeholder={stored?.secret_configured ? '••••••••' : ''}
                onChange={(e) => setField('secret', e.target.value)}
              />
            </Field>
            <div className="flex justify-end">
              <Button onClick={saveEmail} loading={setChannel.isPending}>
                Save
              </Button>
            </div>
          </div>
        </Card>
        </TabsContent>

        <TabsContent value="templates">
        <Card title="Templates">
          <div className="flex flex-col gap-6">
            {(templates.data ?? []).map((t) => {
              const value = templateValue(t)
              return (
                <div key={templateKey(t)} className="border-b border-line pb-5 last:border-b-0 last:pb-0">
                  <p className="text-body-strong font-semibold text-ink">
                    {t.kind} · {t.channel}
                    {t.overridden && <span className="ml-2 text-small text-accent">customized</span>}
                  </p>
                  <div className="mt-3 flex flex-col gap-3">
                    <Field label="Subject">
                      <Input
                        value={value.subject}
                        onChange={(e) => setEdits({ ...edits, [templateKey(t)]: { ...value, subject: e.target.value } })}
                      />
                    </Field>
                    <Field label="Body">
                      <TextArea
                        value={value.body}
                        onChange={(e) => setEdits({ ...edits, [templateKey(t)]: { ...value, body: e.target.value } })}
                      />
                    </Field>
                    {t.channel === 'email' && (
                      <Field label="HTML body (optional)">
                        <TextArea
                          value={value.html_body}
                          onChange={(e) =>
                            setEdits({ ...edits, [templateKey(t)]: { ...value, html_body: e.target.value } })
                          }
                        />
                      </Field>
                    )}
                    <div className="flex justify-end gap-2">
                      {t.overridden && (
                        <Button variant="secondary" onClick={() => resetTemplate(t)}>
                          Reset to default
                        </Button>
                      )}
                      <Button onClick={() => saveTemplate(t)}>Save</Button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </Card>
        </TabsContent>

        <TabsContent value="webhooks">
        <Card title="Webhooks">
          <div className="flex flex-col gap-4">
            {(webhooks.data ?? []).map((w) => (
              <div key={w.id} className="flex items-center justify-between gap-3 border-b border-line pb-3 last:border-b-0 last:pb-0">
                <div className="min-w-0">
                  <p className="truncate text-body text-ink">{w.url}</p>
                  <p className="text-small text-muted">
                    {w.kinds.join(', ') || 'no kinds'} · {w.is_active ? 'active' : 'disabled'}
                    {w.secret_configured ? ' · signed' : ''}
                  </p>
                </div>
                <Button variant="danger-outline" onClick={() => removeWebhook(w.id)}>
                  Delete
                </Button>
              </div>
            ))}
            <div className="flex flex-col gap-3 rounded-md border border-line p-4">
              <Field label="Endpoint URL (https)">
                <Input value={whUrl} onChange={(e) => setWhUrl(e.target.value)} placeholder="https://example.com/hook" />
              </Field>
              <div>
                <p className="text-label font-bold uppercase text-ink-soft">Subscribe to</p>
                <div className="mt-2 flex flex-wrap gap-3">
                  {(kindsCatalog.data?.kinds ?? []).map((k) => (
                    <Checkbox
                      key={k.key}
                      label={k.label}
                      checked={whKinds.includes(k.key)}
                      onCheckedChange={(c) => toggleWhKind(k.key, c === true)}
                    />
                  ))}
                </div>
              </div>
              <Field label="Signing secret" help="Sent as X-Easybiz-Signature (HMAC-SHA256).">
                <Input type="password" value={whSecret} onChange={(e) => setWhSecret(e.target.value)} />
              </Field>
              <div className="flex justify-end">
                <Button onClick={addWebhook} loading={createWebhook.isPending} disabled={!whUrl || whKinds.length === 0}>
                  Add webhook
                </Button>
              </div>
            </div>
          </div>
        </Card>
        </TabsContent>

        <TabsContent value="schedules">
        <Card title="Timezone">
          <div className="flex items-end gap-3">
            <Field label="Timezone" help="Schedule times are computed in this zone (IANA name).">
              <Input value={timezone} onChange={(e) => setTzValue(e.target.value)} />
            </Field>
            <Button onClick={saveTimezone} loading={setTimezone.isPending}>
              Save timezone
            </Button>
          </div>
        </Card>

        <Card title="Schedules">
          <div className="flex flex-col gap-4">
            {(schedules.data ?? []).map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 border-b border-line pb-3 last:border-b-0 last:pb-0">
                <div className="min-w-0">
                  <p className="truncate text-body text-ink">{s.kind}</p>
                  <p className="text-small text-muted">{scheduleSummary(s)}</p>
                </div>
                <Button variant="danger-outline" onClick={() => removeSchedule(s.id)}>
                  Delete
                </Button>
              </div>
            ))}
            <div className="flex flex-col gap-3 rounded-md border border-line p-4">
              <Field label="Kind">
                <Select
                  value={schKind || kinds[0]?.key || ''}
                  onValueChange={setSchKind}
                  options={kinds.map((k) => ({ value: k.key, label: k.label || k.key }))}
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Frequency">
                  <Select
                    value={schFreq}
                    onValueChange={setSchFreq}
                    options={[
                      { value: 'daily', label: 'Daily' },
                      { value: 'weekly', label: 'Weekly' },
                      { value: 'monthly', label: 'Monthly' },
                    ]}
                  />
                </Field>
                <Field label="Hour (0–23)">
                  <Input value={schHour} onChange={(e) => setSchHour(e.target.value)} />
                </Field>
                {schFreq === 'weekly' && (
                  <Field label="Weekday (0=Mon)">
                    <Input value={schWeekday} onChange={(e) => setSchWeekday(e.target.value)} />
                  </Field>
                )}
                {schFreq === 'monthly' && (
                  <Field label="Day (1–28)">
                    <Input value={schDay} onChange={(e) => setSchDay(e.target.value)} />
                  </Field>
                )}
              </div>
              <Field label="Recipients">
                <Select
                  value={schRecip}
                  onValueChange={setSchRecip}
                  options={[
                    { value: 'all', label: 'All members' },
                    { value: 'role', label: 'A role' },
                  ]}
                />
              </Field>
              {schRecip === 'role' && (
                <Field label="Role name">
                  <Input value={schRole} onChange={(e) => setSchRole(e.target.value)} />
                </Field>
              )}
              <div className="flex justify-end">
                <Button
                  onClick={addSchedule}
                  loading={createSchedule.isPending}
                  disabled={kinds.length === 0 || (schRecip === 'role' && !schRole)}
                >
                  Add schedule
                </Button>
              </div>
            </div>
          </div>
        </Card>
        </TabsContent>
      </Tabs>
    </PageLayout>
  )
}
