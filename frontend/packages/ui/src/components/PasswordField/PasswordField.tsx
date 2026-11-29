import { useId, useState, type KeyboardEvent } from 'react'
import { cn } from '../../cn'
import { Input } from '../Input/Input'

export interface PasswordRule {
  label: string
  test: (value: string) => boolean
}

export interface PasswordFieldProps {
  label?: string
  value: string
  onChange: (value: string) => void
  /** Optional new-password rule checklist — ✓ when met, ○ when unmet. */
  rules?: PasswordRule[]
  placeholder?: string
  id?: string
  invalid?: boolean
  error?: string
  className?: string
}

/** Password input with a Show/Hide toggle, a Caps-Lock hint, and an optional rule checklist. */
export function PasswordField({
  label = 'Password',
  value,
  onChange,
  rules,
  placeholder,
  id,
  invalid,
  error,
  className,
}: PasswordFieldProps) {
  const generatedId = useId()
  const resolvedId = id ?? generatedId
  const [visible, setVisible] = useState(false)
  const [capsLockOn, setCapsLockOn] = useState(false)

  function handleModifierCheck(event: KeyboardEvent<HTMLInputElement>) {
    setCapsLockOn(event.getModifierState('CapsLock'))
  }

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={resolvedId} className="text-label font-bold uppercase text-ink-soft">
        {label}
      </label>
      <div className="relative">
        <Input
          id={resolvedId}
          type={visible ? 'text' : 'password'}
          value={value}
          placeholder={placeholder}
          invalid={invalid ?? Boolean(error)}
          onChange={(e) => onChange(e.target.value)}
          onKeyUp={handleModifierCheck}
          onKeyDown={handleModifierCheck}
          className="pr-16"
        />
        <button
          type="button"
          aria-label={visible ? 'Hide password' : 'Show password'}
          onClick={() => setVisible((v) => !v)}
          className="absolute inset-y-0 right-0 flex items-center px-3 text-small text-muted hover:text-ink"
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      </div>
      {capsLockOn && <p className="text-small text-warn">Caps Lock is on</p>}
      {error && (
        <p role="alert" className="text-small text-warn">
          {error}
        </p>
      )}
      {rules && rules.length > 0 && (
        <ul className="flex flex-col gap-1">
          {rules.map((rule) => {
            const met = rule.test(value)
            return (
              <li
                key={rule.label}
                className={cn('flex items-center gap-1.5 text-small', met ? 'text-ink-soft' : 'text-muted')}
              >
                <span aria-hidden="true">{met ? '✓' : '○'}</span>
                {rule.label}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
