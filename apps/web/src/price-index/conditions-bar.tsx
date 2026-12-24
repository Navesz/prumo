import { useState, type ReactNode } from 'react'
import { useI18n } from '../i18n/index.js'
import { DEFAULTS, LIMITS, SIZES, VOLUMES, wholeNumber, type Conditions } from './conditions.js'
import { count } from './money.js'

/**
 * What the numbers are the price of, written at the top like the test conditions on a
 * datasheet. Changing one changes every number below, in the browser.
 *
 * Each group is a set of radio buttons with the last one open for another value, so the
 * arrow keys work as they do in any form.
 */
export function ConditionsBar({
  conditions,
  onChange,
}: {
  conditions: Conditions
  onChange: (change: Partial<Conditions>) => void
}) {
  const { m, locale } = useI18n()
  const [open, setOpen] = useState(false)
  const { width, height, steps, images } = conditions

  const changed =
    width !== DEFAULTS.width ||
    height !== DEFAULTS.height ||
    steps !== DEFAULTS.steps ||
    images !== DEFAULTS.images

  return (
    <section className="conditions" aria-label={m.conditions.legend}>
      {/* On a phone the four groups are taller than the first rows of the table, and the
          title already says the size and the volume. */}
      <p className="conditions-summary">
        <span>
          {width} × {height} ·{' '}
          {steps === null ? m.conditions.ownStepsShort : m.conditions.stepsValue(steps)} ·{' '}
          {m.conditions.imagesValue(count(images, locale), images === 1)}
        </span>
        <button
          type="button"
          className="link"
          aria-expanded={open}
          aria-controls="conditions-form"
          onClick={() => setOpen(!open)}
        >
          {m.conditions.change}
        </button>
      </p>

      <form
        id="conditions-form"
        className={open ? 'conditions-form is-open' : 'conditions-form'}
        onSubmit={(event) => event.preventDefault()}
      >
        <Choice
          name="size"
          legend={m.conditions.size}
          options={SIZES.map(([w, h]) => ({
            label: w === h ? `${w}²` : `${w} × ${h}`,
            spoken: `${w} × ${h}`,
            checked: w === width && h === height,
            choose: () => onChange({ width: w, height: h }),
          }))}
        >
          <NumberField
            label={m.conditions.width}
            value={width}
            limits={LIMITS.side}
            digits={4}
            onChange={(value) => onChange({ width: value })}
          />
          <span aria-hidden="true">×</span>
          <NumberField
            label={m.conditions.height}
            value={height}
            limits={LIMITS.side}
            digits={4}
            onChange={(value) => onChange({ height: value })}
          />
        </Choice>

        <Choice
          name="steps"
          legend={m.conditions.steps}
          hint={m.conditions.stepsHint}
          options={[
            {
              label: m.conditions.ownSteps,
              checked: steps === null,
              choose: () => onChange({ steps: null }),
            },
          ]}
          onOther={() => onChange({ steps: steps ?? 25 })}
        >
          <NumberField
            label={m.conditions.stepsInput}
            value={steps ?? 25}
            limits={LIMITS.steps}
            digits={3}
            onChange={(value) => onChange({ steps: value })}
          />
        </Choice>

        <Choice
          name="images"
          legend={m.conditions.images}
          options={VOLUMES.map((volume) => ({
            label: count(volume, locale),
            checked: volume === images,
            choose: () => onChange({ images: volume }),
          }))}
        >
          <NumberField
            label={m.conditions.imagesInput}
            value={images}
            limits={LIMITS.images}
            digits={9}
            onChange={(value) => onChange({ images: value })}
          />
        </Choice>

        <button
          type="button"
          className="link conditions-reset"
          disabled={!changed}
          onClick={() =>
            onChange({
              width: DEFAULTS.width,
              height: DEFAULTS.height,
              steps: DEFAULTS.steps,
              images: DEFAULTS.images,
            })
          }
        >
          {m.conditions.reset}
        </button>
      </form>
    </section>
  )
}

interface Option {
  readonly label: string
  /** Where the label is short for the eye, what a screen reader says. */
  readonly spoken?: string
  readonly checked: boolean
  readonly choose: () => void
}

function Choice({
  name,
  legend,
  hint,
  options,
  onOther,
  children,
}: {
  name: string
  legend: string
  hint?: string
  options: readonly Option[]
  onOther?: () => void
  /** The field for a value that is not in the list. */
  children: ReactNode
}) {
  const { m } = useI18n()
  // Whoever opens "other" keeps the field, even while the value passes through 1024.
  const [asked, setAsked] = useState(false)
  const other = asked || !options.some((option) => option.checked)

  return (
    <fieldset className="choice">
      <legend>{legend}</legend>
      <div className="choice-options">
        {options.map((option) => (
          <label key={option.label} className="option">
            <input
              type="radio"
              name={name}
              checked={!other && option.checked}
              aria-label={option.spoken}
              onChange={() => {
                setAsked(false)
                option.choose()
              }}
            />
            <span>{option.label}</span>
          </label>
        ))}
        <label className="option">
          <input
            type="radio"
            name={name}
            checked={other}
            onChange={() => {
              setAsked(true)
              onOther?.()
            }}
          />
          <span>{m.conditions.other}</span>
        </label>
        {other && <span className="choice-other">{children}</span>}
        {other && hint && <small className="choice-hint">{hint}</small>}
      </div>
    </fieldset>
  )
}

/**
 * A number typed by a person. What is in the field and what the page uses are two things:
 * on the way from 1024 to 2048 the field is empty and then "2", and neither is a size.
 */
function NumberField({
  label,
  value,
  limits,
  digits,
  onChange,
}: {
  label: string
  value: number
  limits: { readonly min: number; readonly max: number }
  digits: number
  onChange: (value: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const text = draft ?? String(value)
  const valid = wholeNumber(text, limits) !== null

  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      className="field field-number"
      style={{ inlineSize: `${digits + 2.5}ch` }}
      aria-label={label}
      aria-invalid={!valid}
      title={`${limits.min}–${limits.max}`}
      maxLength={digits}
      value={text}
      onChange={(event) => {
        setDraft(event.target.value)
        const next = wholeNumber(event.target.value, limits)
        if (next !== null) onChange(next)
      }}
      onBlur={() => setDraft(null)}
    />
  )
}
