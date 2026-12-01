import { Button, useTheme } from '@easybiz/ui'
import { AlertSection } from './sections/AlertSection'
import { AvatarSection } from './sections/AvatarSection'
import { BadgeSection } from './sections/BadgeSection'
import { ButtonSection } from './sections/ButtonSection'
import { CalendarSection } from './sections/CalendarSection'
import { CheckboxSection } from './sections/CheckboxSection'
import { ChoiceSection } from './sections/ChoiceSection'
import { CommandPaletteSection } from './sections/CommandPaletteSection'
import { DataGridSection } from './sections/DataGridSection'
import { DataTableSection } from './sections/DataTableSection'
import { DetailListSection } from './sections/DetailListSection'
import { DialogSection } from './sections/DialogSection'
import { EmptyStateSection } from './sections/EmptyStateSection'
import { FieldSection } from './sections/FieldSection'
import { FilterBarSection } from './sections/FilterBarSection'
import { InputSection } from './sections/InputSection'
import { KbdSection } from './sections/KbdSection'
import { MultiSelectSection } from './sections/MultiSelectSection'
import { NotificationPanelSection } from './sections/NotificationPanelSection'
import { PageHeaderSection } from './sections/PageHeaderSection'
import { PaginationSection } from './sections/PaginationSection'
import { PasswordFieldSection } from './sections/PasswordFieldSection'
import { PermissionMatrixSection } from './sections/PermissionMatrixSection'
import { RadioGroupSection } from './sections/RadioGroupSection'
import { SelectSection } from './sections/SelectSection'
import { SidebarSection } from './sections/SidebarSection'
import { SidePanelSection } from './sections/SidePanelSection'
import { SkeletonSection } from './sections/SkeletonSection'
import { SpinnerSection } from './sections/SpinnerSection'
import { StatusChipSection } from './sections/StatusChipSection'
import { StepperSection } from './sections/StepperSection'
import { TabsSection } from './sections/TabsSection'
import { TagInputSection } from './sections/TagInputSection'
import { TextAreaSection } from './sections/TextAreaSection'
import { TimeGridSection } from './sections/TimeGridSection'
import { ToastSection } from './sections/ToastSection'
import { TooltipSection } from './sections/TooltipSection'
import { TopBarSection } from './sections/TopBarSection'

/** Mirrors `COMPONENT_SECTIONS` (src/routes/sections/componentSections.ts) — kept as JSX here
 * rather than rendered from the array so each section can be a plain, readable component. */
function Showcase() {
  return (
    <>
      <ButtonSection />
      <KbdSection />
      <StatusChipSection />
      <AlertSection />
      <BadgeSection />
      <AvatarSection />
      <SpinnerSection />
      <SkeletonSection />
      <EmptyStateSection />
      <InputSection />
      <FieldSection />
      <CheckboxSection />
      <RadioGroupSection />
      <ChoiceSection />
      <SelectSection />
      <MultiSelectSection />
      <TagInputSection />
      <TextAreaSection />
      <PasswordFieldSection />
      <CalendarSection />
      <PageHeaderSection />
      <TabsSection />
      <PaginationSection />
      <FilterBarSection />
      <DataTableSection />
      <DataGridSection />
      <DetailListSection />
      <PermissionMatrixSection />
      <TimeGridSection />
      <SidebarSection />
      <TopBarSection />
      <StepperSection />
      <DialogSection />
      <SidePanelSection />
      <TooltipSection />
      <CommandPaletteSection />
      <ToastSection />
      <NotificationPanelSection />
    </>
  )
}

function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const next = theme === 'light' ? 'dark' : 'light'
  return (
    <Button variant="secondary" size="sm" onClick={() => setTheme(next)}>
      Switch to {next}
    </Button>
  )
}

/** `/design-system` — one example of every `@easybiz/ui` component, grouped by section. */
export function DesignSystem() {
  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-surface px-6 py-4">
        <div>
          <h1 className="text-page-title font-bold text-ink">Design system</h1>
          <p className="text-small text-muted">Every @easybiz/ui component, light and dark.</p>
        </div>
        <ThemeToggle />
      </header>
      <main className="mx-auto flex max-w-5xl flex-col gap-10 px-6 py-10">
        <Showcase />
      </main>
    </div>
  )
}
