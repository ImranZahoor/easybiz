import { useState } from 'react'
import { Button, Field, Input } from '@easybiz/ui'
import { ApiError } from '@easybiz/api-client'
import { useValidateComponent } from './payrollAdmin'

interface FormulaFieldProps {
  code: string
  value: string
  onChange: (value: string) => void
  variables: string[]
}

/** A pay-formula input validated live against the engine, with a palette of available names. */
export function FormulaField({ code, value, onChange, variables }: FormulaFieldProps) {
  const validate = useValidateComponent()
  const [error, setError] = useState<string | null>(null)
  const [valid, setValid] = useState(false)

  async function check() {
    if (!value.trim()) {
      setError(null)
      setValid(false)
      return
    }
    try {
      await validate.mutateAsync({ data: { code: code || '__draft__', method: 'formula', config: { formula: value } } })
      setError(null)
      setValid(true)
    } catch (err) {
      setValid(false)
      setError(err instanceof ApiError ? err.detail : 'Invalid formula')
    }
  }

  return (
    <div>
      <Field
        label="Formula"
        error={error ?? undefined}
        help={valid ? 'Formula is valid.' : 'Use component codes and pay variables; validated on blur.'}
      >
        <Input
          value={value}
          onChange={(event) => {
            onChange(event.target.value)
            setValid(false)
          }}
          onBlur={() => void check()}
          placeholder="basic / divisor_days / hours_per_day * ot_hours"
        />
      </Field>
      <div className="mt-2 flex flex-wrap gap-1">
        {variables.map((name) => (
          <Button
            key={name}
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onChange(value ? `${value} ${name}` : name)
              setValid(false)
            }}
          >
            {name}
          </Button>
        ))}
      </div>
    </div>
  )
}
