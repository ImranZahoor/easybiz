import { useMemo, useState } from 'react'
import { Button, Card, Checkbox, Field, Input, PageLayout, Spinner, TextArea, useToast } from '@easybiz/ui'
import {
  useEasybizCoreNotificationsApiCreateWebhook,
  useEasybizCoreNotificationsApiDeleteTemplate,
  useEasybizCoreNotificationsApiDeleteWebhook,
  useEasybizCoreNotificationsApiKindsCatalog,
  useEasybizCoreNotificationsApiListChannels,
  useEasybizCoreNotificationsApiListTemplates,
  useEasybizCoreNotificationsApiListWebhooks,
  useEasybizCoreNotificationsApiSetChannel,
  useEasybizCoreNotificationsApiSetTemplate,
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

  const [whUrl, setWhUrl] = useState('')
  const [whSecret, setWhSecret] = useState('')
  const [whKinds, setWhKinds] = useState<string[]>([])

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
      <div className="flex flex-col gap-6">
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
      </div>
    </PageLayout>
  )
}
