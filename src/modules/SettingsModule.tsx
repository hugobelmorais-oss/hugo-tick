import { Bell, Database, Download, FileUp, Palette, Paperclip, Puzzle, Timer, Trash2, Upload, Wand2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { updateSettings, useSettings, type AppSettings, type SmartListKey, type Visibility } from '../db/settings'
import { ensureSeed } from '../db/db'
import { exportBackup, importAttachmentFiles, importAttachmentLinks, importBackup, importTickTick, wipeAll, type TTBundle } from '../lib/importExport'
import { SMART_BOTTOM, SMART_LISTS } from '../lib/views'
import { MODULES } from '../components/NavRail'
import { ConfirmModal } from '../components/editors'
import { Btn, inputCls } from '../components/ui'
import { useUI } from '../store/ui'

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="mb-6 rounded-2xl border border-line bg-panel p-4 md:p-5">
      <h2 className="mb-3 flex items-center gap-2 text-[15px] font-bold">
        <span className="text-accent">{icon}</span>
        {title}
      </h2>
      {children}
    </section>
  )
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-line/60 py-2.5 last:border-0">
      <div className="min-w-48 flex-1">
        <div className="text-[14px]">{label}</div>
        {hint && <div className="text-[12.5px] text-ink-3">{hint}</div>}
      </div>
      {children}
    </div>
  )
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-accent' : 'bg-line'}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  )
}

function Segmented<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-lg bg-hover p-0.5 text-[12.5px] font-semibold">
      {options.map(([v, l]) => (
        <button key={String(v)} onClick={() => onChange(v)} className={`rounded-md px-2.5 py-1 ${value === v ? 'bg-panel text-ink shadow-sm' : 'text-ink-3'}`}>
          {l}
        </button>
      ))}
    </div>
  )
}

function NumberInput({ value, onChange, min = 1, max = 180, label }: { value: number; onChange: (v: number) => void; min?: number; max?: number; label: string }) {
  return (
    <input
      type="number"
      aria-label={label}
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(Math.max(min, Math.min(max, +e.target.value || min)))}
      className={`${inputCls} w-20 py-1`}
    />
  )
}

function StorageInfo() {
  const [info, setInfo] = useState<{ usage: number; quota: number; persisted: boolean } | null>(null)
  const refresh = async () => {
    if (!navigator.storage?.estimate) return
    const e = await navigator.storage.estimate()
    const persisted = (await navigator.storage.persisted?.()) ?? false
    setInfo({ usage: e.usage ?? 0, quota: e.quota ?? 0, persisted })
  }
  useEffect(() => {
    refresh()
  }, [])
  if (!info) return null
  return (
    <Row
      label="Armazenamento neste aparelho"
      hint={`${(info.usage / 1024 / 1024).toFixed(1)} MB usados de ${(info.quota / 1024 / 1024 / 1024).toFixed(1)} GB. ${info.persisted ? 'Protegido contra limpeza automática do navegador.' : 'O navegador pode apagar os dados se faltar espaço.'}`}
    >
      {!info.persisted && (
        <Btn
          className="border border-line"
          onClick={async () => {
            await navigator.storage.persist?.()
            refresh()
          }}
        >
          Proteger dados
        </Btn>
      )}
    </Row>
  )
}

export default function SettingsModule() {
  const s = useSettings()
  const set = (patch: Partial<AppSettings>) => updateSettings(patch)
  const toast = useUI((st) => st.toast)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmWipe, setConfirmWipe] = useState(false)
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied')
  const backupRef = useRef<HTMLInputElement>(null)
  const ttRef = useRef<HTMLInputElement>(null)
  const attRef = useRef<HTMLInputElement>(null)

  const download = async () => {
    const blob = await exportBackup()
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `hugo-tick-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const readJson = async (f: File) => JSON.parse(await f.text())

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-y-auto scroll-thin">
      <div className="mx-auto w-full max-w-3xl px-4 pt-4 pb-24 md:px-6">
        <h1 className="mb-4 text-[21px] font-bold">Configurações</h1>

        <Section icon={<Palette size={18} />} title="Aparência">
          <Row label="Tema">
            <Segmented value={s.theme} options={[['light', 'Claro'], ['dark', 'Escuro'], ['system', 'Sistema']]} onChange={(theme) => set({ theme })} />
          </Row>
        </Section>

        <Section icon={<Puzzle size={18} />} title="Módulos">
          <p className="mb-2 text-[13px] text-ink-3">Desligue o que você não usa: o módulo some da barra lateral e os dados continuam guardados.</p>
          {MODULES.filter((m) => m.key !== 'tasks').map((m) => (
            <Row key={m.key} label={m.label}>
              <Toggle
                label={m.label}
                on={s.modules[m.key as keyof AppSettings['modules']]}
                onChange={(v) => set({ modules: { ...s.modules, [m.key]: v } })}
              />
            </Row>
          ))}
        </Section>

        <Section icon={<Wand2 size={18} />} title="Listas inteligentes">
          {[...SMART_LISTS, ...SMART_BOTTOM].map((l) => (
            <Row key={l.id} label={l.name}>
              <Segmented<Visibility>
                value={s.smartLists[l.id]}
                options={[['show', 'Mostrar'], ['auto', 'Se houver itens'], ['hide', 'Ocultar']]}
                onChange={(v) => set({ smartLists: { ...s.smartLists, [l.id as SmartListKey]: v } })}
              />
            </Row>
          ))}
        </Section>

        <Section icon={<Bell size={18} />} title="Datas, lembretes e adição rápida">
          <Row label="Início da semana">
            <Segmented value={s.weekStart} options={[[0, 'Domingo'], [1, 'Segunda']]} onChange={(weekStart) => set({ weekStart })} />
          </Row>
          <Row label="Formato de hora">
            <Segmented value={s.timeFormat} options={[['24h', '24 h'], ['12h', '12 h']]} onChange={(timeFormat) => set({ timeFormat })} />
          </Row>
          <Row label="Data padrão de novas tarefas" hint="Fora das listas Hoje/Amanhã, que já definem a data">
            <Segmented value={s.defaultDateForNew} options={[['none', 'Nenhuma'], ['today', 'Hoje']]} onChange={(defaultDateForNew) => set({ defaultDateForNew })} />
          </Row>
          <Row label="Lembrete padrão" hint="Aplicado quando a tarefa ganha data">
            <select
              value={s.defaultReminder === null ? 'none' : String(s.defaultReminder)}
              onChange={(e) => set({ defaultReminder: e.target.value === 'none' ? null : +e.target.value })}
              className={`${inputCls} w-44 py-1`}
            >
              <option value="none">Nenhum</option>
              <option value="0">No horário</option>
              <option value="-5">5 min antes</option>
              <option value="-30">30 min antes</option>
              <option value="-60">1 h antes</option>
            </select>
          </Row>
          <Row label="Mostrar atrasadas em Hoje">
            <Toggle label="Mostrar atrasadas em Hoje" on={s.showOverdueInToday} onChange={(showOverdueInToday) => set({ showOverdueInToday })} />
          </Row>
          <Row label="Reconhecer datas ao digitar" hint="“amanhã 15h”, “toda segunda”, “dia 10”, “15/12”">
            <Toggle label="Reconhecer datas ao digitar" on={s.smartRecognition} onChange={(smartRecognition) => set({ smartRecognition })} />
          </Row>
          <Row label="Remover do título o texto reconhecido">
            <Toggle label="Remover do título o texto reconhecido" on={s.removeRecognizedText} onChange={(removeRecognizedText) => set({ removeRecognizedText })} />
          </Row>
          <Row label="Som ao concluir tarefa">
            <Toggle label="Som ao concluir tarefa" on={s.completionSound} onChange={(completionSound) => set({ completionSound })} />
          </Row>
          <Row
            label="Notificações"
            hint={
              perm === 'granted'
                ? 'Ativadas. Os lembretes tocam enquanto o app estiver aberto (inclusive minimizado).'
                : perm === 'denied'
                  ? 'Bloqueadas no navegador. Libere nas permissões do site.'
                  : 'Permita para receber lembretes.'
            }
          >
            {perm === 'default' && (
              <Btn kind="primary" onClick={async () => setPerm(await Notification.requestPermission())}>
                Permitir
              </Btn>
            )}
          </Row>
        </Section>

        <Section icon={<Timer size={18} />} title="Pomodoro">
          <Row label="Foco (min)"><NumberInput label="Foco" value={s.pomo.focus} onChange={(focus) => set({ pomo: { ...s.pomo, focus } })} /></Row>
          <Row label="Pausa curta (min)"><NumberInput label="Pausa curta" value={s.pomo.short} onChange={(short) => set({ pomo: { ...s.pomo, short } })} /></Row>
          <Row label="Pausa longa (min)"><NumberInput label="Pausa longa" value={s.pomo.long} onChange={(long) => set({ pomo: { ...s.pomo, long } })} /></Row>
          <Row label="Pausa longa a cada"><NumberInput label="Pausa longa a cada" max={12} value={s.pomo.longEvery} onChange={(longEvery) => set({ pomo: { ...s.pomo, longEvery } })} /></Row>
          <Row label="Iniciar pausas automaticamente"><Toggle label="Iniciar pausas automaticamente" on={s.pomo.autoStartBreak} onChange={(autoStartBreak) => set({ pomo: { ...s.pomo, autoStartBreak } })} /></Row>
          <Row label="Iniciar foco após a pausa"><Toggle label="Iniciar foco após a pausa" on={s.pomo.autoStartFocus} onChange={(autoStartFocus) => set({ pomo: { ...s.pomo, autoStartFocus } })} /></Row>
          <Row label="Som ao terminar"><Toggle label="Som ao terminar" on={s.pomo.sound} onChange={(sound) => set({ pomo: { ...s.pomo, sound } })} /></Row>
        </Section>

        <Section icon={<Database size={18} />} title="Dados e backup">
          <p className="mb-2 text-[13px] text-ink-3">Seus dados ficam só neste aparelho até a sincronização chegar. Faça backups com frequência.</p>
          <StorageInfo />
          <Row label="Exportar backup" hint="Arquivo .json com listas, tarefas, notas, hábitos, foco e configurações (sem os arquivos anexados)">
            <Btn className="flex items-center gap-1.5 border border-line" onClick={download}><Download size={15} /> Exportar</Btn>
          </Row>
          <Row label="Restaurar backup do Hugo Tick">
            <Btn className="flex items-center gap-1.5 border border-line" onClick={() => backupRef.current?.click()}><Upload size={15} /> Escolher arquivo</Btn>
          </Row>
          <Row label="Importar do TickTick" hint="Arquivo “ticktick-para-hugo-tick.json”. Pode ser reimportado: itens com o mesmo id são atualizados">
            <Btn kind="primary" className="flex items-center gap-1.5" disabled={!!busy} onClick={() => ttRef.current?.click()}>
              <FileUp size={15} /> {busy === 'tt' ? 'Importando…' : 'Importar'}
            </Btn>
          </Row>
          <Row label="Importar anexos do TickTick" hint="Arquivo de links do Google Drive (.json) ou os próprios arquivos (nomes no formato id__arquivo)">
            <Btn className="flex items-center gap-1.5 border border-line" disabled={!!busy} onClick={() => attRef.current?.click()}>
              <Paperclip size={15} /> {busy === 'att' ? 'Importando…' : 'Escolher arquivos'}
            </Btn>
          </Row>
          <Row label="Apagar todos os dados deste aparelho">
            <Btn kind="danger" className="flex items-center gap-1.5" onClick={() => setConfirmWipe(true)}><Trash2 size={15} /> Apagar</Btn>
          </Row>
        </Section>

        <p className="text-center text-[12px] text-ink-3">Hugo Tick · versão 0.1 · dados locais</p>
      </div>

      <input
        ref={backupRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try {
            const n = await importBackup(await readJson(f))
            toast({ text: `Backup restaurado (${n} registros)` })
          } catch (err) {
            toast({ text: (err as Error).message })
          }
        }}
      />
      <input
        ref={ttRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          setBusy('tt')
          try {
            await navigator.storage?.persist?.()
            const r = await importTickTick((await readJson(f)) as TTBundle)
            toast({ text: `Importados: ${r.lists} listas, ${r.tasks} tarefas e notas, ${r.tags} etiquetas, ${r.focus} registros de foco` })
          } catch (err) {
            toast({ text: `Falha na importação: ${(err as Error).message}` })
          } finally {
            setBusy(null)
          }
        }}
      />
      <input
        ref={attRef}
        type="file"
        multiple
        hidden
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          if (!files.length) return
          setBusy('att')
          try {
            if (files.length === 1 && files[0].name.toLowerCase().endsWith('.json')) {
              const r = await importAttachmentLinks(await readJson(files[0]))
              toast({ text: `${r.matched} anexo(s) ligados ao Google Drive (de ${r.total} links)` })
              return
            }
            await navigator.storage?.persist?.()
            const r = await importAttachmentFiles(files)
            toast({ text: `${r.matched} anexo(s) vinculados${r.unmatched.length ? `; ${r.unmatched.length} sem correspondência` : ''}` })
          } catch (err) {
            toast({ text: (err as Error).message })
          } finally {
            setBusy(null)
          }
        }}
      />
      {confirmWipe && (
        <ConfirmModal
          title="Apagar todos os dados"
          text="Listas, tarefas, notas, hábitos, registros e anexos deste aparelho serão apagados. Exporte um backup antes."
          confirm="Apagar tudo"
          onConfirm={async () => {
            await wipeAll()
            await ensureSeed()
            toast({ text: 'Dados apagados' })
          }}
          onClose={() => setConfirmWipe(false)}
        />
      )}
    </div>
  )
}
