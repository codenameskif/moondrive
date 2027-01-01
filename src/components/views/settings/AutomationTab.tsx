import { SettingsChoice } from '../../SettingsChoice';
import {ruleIssue} from '../../../utils/ruleIssue'
import {loadMapShortcuts} from '../../../utils/mapRouting'
import {useNavigation} from '../../../navigation/NavigationCore'
import {speedUnitLabel,convertSpeedValue} from '../../../utils/units'
import React, { useState } from 'react';
import {
  ArrowRight,
  BluetoothOff,
  ChevronDown,
  ChevronUp,
  LightbulbOff,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  BluetoothSolid,
  CarSolid,
  GaugeSolid,
  LightbulbSolid,
  MoonSolid,
  SunSolid,
  WifiSolid,
} from '../../icons/SolidIcons';
import { DEFAULT_SETTINGS } from '../../../data/defaults';
import {
  describeAutomationAction,
  describeAutomationTrigger,
} from '../../../hooks/useAutomationEngine';
import { useTimedConfirm } from '../../../hooks/useTimedConfirm';
import type {
  AutomationAction,
  AutomationActionType,
  AutomationRule,
  AutomationTriggerType,
  LauncherSettings,
} from '../../../types/launcher';
import { getAppLocale, t, useLang } from '../../../utils/i18n';
import { ToggleSlider } from '../../ToggleSlider';
import { ToggleTrack } from '../../ToggleSwitch';
import { ToggleCard } from './secondary/ToggleCard';

function getTriggerOptions(): Array<{ value: AutomationTriggerType; label: string }> {
  return [
    { value: 'bt_named', label: t('Подключилось выбранное устройство') },
    { value: 'bt_left', label: t('Отключилось выбранное устройство') },
    { value: 'wifi_named', label: t('Подключение к выбранной сети') },
    { value: 'usb_storage', label: t('Подключён USB-накопитель') },
    { value: 'engine_on', label: t('Двигатель запущен') },
    { value: 'engine_off', label: t('Двигатель остановлен') },
    { value: 'acc_on', label: t('Включение ACC') },
    { value: 'acc_off', label: t('Выключение ACC') },
    { value: 'route_on', label: t('Начато ведение по маршруту') },
    { value: 'route_off', label: t('Завершено ведение по маршруту') },
    { value: 'zone_in', label: t('Въезд в геозону') },
    { value: 'zone_out', label: t('Выезд из геозоны') },
    { value: 'fuel_low', label: t('Топливо ниже порога') },
    { value: 'dtc_new', label: t('Новый код ошибки ЭБУ') },
    { value: 'external_in', label: t('Внешнее событие Android') },
    { value: 'bt_connected', label: t('Подключился Bluetooth') },
    { value: 'bt_disconnected', label: t('Отключился Bluetooth') },
    { value: 'headlights_on', label: t('Включились фары') },
    { value: 'headlights_off', label: t('Выключились фары') },
    { value: 'speed_above', label: t('Скорость выше порога') },
    { value: 'speed_below', label: t('Скорость ниже порога') },
    { value: 'night_time', label: t('Наступила ночь') },
    { value: 'day_time', label: t('Наступил день') },
    { value: 'obd_connected', label: t('Подключился OBD-II') },
    { value: 'wifi_connected', label: t('Подключился Wi-Fi') },
  ];
}

function getActionOptions(): Array<{ value: AutomationActionType; label: string }> {
  return [
    { value: 'launch_pkg', label: t('Запустить приложение по пакету') },
    { value: 'audio_source', label: t('Выбрать источник музыки') },
    { value: 'route_home', label: t('Построить маршрут домой') },
    { value: 'park_save', label: t('Сохранить место стоянки') },
    { value: 'park_time', label: t('Запустить таймер стоянки') },
    { value: 'obd_report', label: t('Сохранить отчёт ЭБУ') },
    { value: 'backup_now', label: t('Сохранить локальную копию') },
    { value: 'external_out', label: t('Отправить событие Android') },
    { value: 'play_media', label: t('Включить музыку') },
    { value: 'pause_media', label: t('Пауза музыки') },
    { value: 'set_theme_dark', label: t('Ночная тема') },
    { value: 'set_theme_light', label: t('Дневная тема') },
    { value: 'set_theme_auto', label: t('Авто-тема') },
    { value: 'set_brightness', label: t('Установить яркость') },
    { value: 'set_volume', label: t('Установить громкость') },
    { value: 'dim_extras', label: t('Приглушить лишнее') },
    { value: 'open_map', label: t('Открыть карту') },
    { value: 'open_media', label: t('Открыть плеер') },
  ];
}

function renderTriggerIcon(trigger: AutomationTriggerType) {
  switch (trigger) {
    case 'bt_connected':
      return <BluetoothSolid className="w-4 h-4 shrink-0" />;
    case 'bt_disconnected':
      return <BluetoothOff className="w-4 h-4 shrink-0" />;
    case 'headlights_on':
      return <LightbulbSolid className="w-4 h-4 shrink-0" />;
    case 'headlights_off':
      return <LightbulbOff className="w-4 h-4 shrink-0" />;
    case 'speed_above':
    case 'speed_below':
      return <GaugeSolid className="w-4 h-4 shrink-0" />;
    case 'night_time':
      return <MoonSolid className="w-4 h-4 shrink-0" />;
    case 'day_time':
      return <SunSolid className="w-4 h-4 shrink-0" />;
    case 'obd_connected':
      return <CarSolid className="w-4 h-4 shrink-0" />;
    default:
      return <CarSolid className="w-4 h-4 shrink-0" />;
    case 'wifi_connected':
      return <WifiSolid className="w-4 h-4 shrink-0" />;
  }
}

export interface AutomationTabProps {
  settings: LauncherSettings;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  onRunRuleNow?: (ruleId: string) => void;
  lastTriggeredMap?: Record<string, number>;
  driveFocusActive?: boolean;
}

export const AutomationTab: React.FC<AutomationTabProps> = ({
  settings,
  onUpdateSettings,
  onRunRuleNow,
  lastTriggeredMap = {},
  driveFocusActive = false,
}) => {
  useLang();
  const [expandedRuleId, setExpandedRuleId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useTimedConfirm<string>();

  const automation = settings.automationSettings ?? DEFAULT_SETTINGS.automationSettings!;
  const rules = automation.rules;
  const nav=useNavigation()
  const places=React.useMemo(()=>loadMapShortcuts().filter(p=>p.lat!=null&&p.lng!=null),[])
  const showSpeed=(v:number)=>convertSpeedValue(v,settings.vehicleSettings.speedUnit,settings.systemSettings.language)+' '+speedUnitLabel(settings.vehicleSettings.speedUnit,settings.systemSettings.language)


  const updateAutomation = (
    updater: (prev: NonNullable<LauncherSettings['automationSettings']>) => NonNullable<LauncherSettings['automationSettings']>,
  ) => {
    onUpdateSettings((p) => {
      const current = p.automationSettings ?? {
        enabled: true,
        rules: (DEFAULT_SETTINGS.automationSettings?.rules ?? []).map((r) => ({
          ...r,
          actions: r.actions.map((a) => ({ ...a })),
        })),
      };
      return {
        ...p,
        automationSettings: updater(current),
      };
    });
  };

  const updateRule = (ruleId: string, updater: (rule: AutomationRule) => AutomationRule) => {
    updateAutomation((prev) => ({
      ...prev,
      rules: prev.rules.map((r) => (r.id === ruleId ? updater(r) : r)),
    }));
  };

  const handleAddRule = () => {
    const id = `rule-${Date.now()}`;
    const newRule: AutomationRule = {
      id,
      name: t('Новый сценарий'),
      enabled: true,
      trigger: 'bt_connected',
      actions: [{ type: 'play_media' }],
    };
    updateAutomation((prev) => ({
      ...prev,
      rules: [...prev.rules, newRule],
    }));
    setExpandedRuleId(id);
  };

  const handleDeleteRule = (ruleId: string) => {
    if (confirmDeleteId !== ruleId) {
      setConfirmDeleteId(ruleId);
      return;
    }
    setConfirmDeleteId(null);
    updateAutomation((prev) => ({
      ...prev,
      rules: prev.rules.filter((r) => r.id !== ruleId),
    }));
    if (expandedRuleId === ruleId) setExpandedRuleId(null);
  };

  const handleActionTypeChange = (
    rule: AutomationRule,
    index: number,
    nextType: AutomationActionType,
  ) => {
    const nextAction: AutomationAction =
      nextType === 'set_brightness'
        ? { type: nextType, value: 25 }
        : nextType === 'set_volume'
          ? { type: nextType, value: 40 }
          : { type: nextType };
    updateRule(rule.id, (r) => ({
      ...r,
      actions: r.actions.map((a, idx) => (idx === index ? nextAction : a)),
    }));
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100">
          {t('Сценарии автоматизации')}
        </h2>
        <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1">
          {t('Простые правила «Если → То» для ежедневных поездок')}
        </p>
      </div>

      <div data-setting="rules"><ToggleCard
        help="rules" label={t('Автоматические сценарии')}
        hint={
          driveFocusActive
            ? t('Сейчас активен тихий режим экрана')
            : t('Выполнять действия при изменении скорости, фар, Bluetooth и темы')
        }
        checked={automation.enabled}
        onChange={(next) =>
          updateAutomation((prev) => ({ ...prev, enabled: next }))
        }
      /></div>

      {!automation.enabled&&<p className="text-xs">{t('Автозапуск приостановлен. Правила можно редактировать.')}</p>}
      <div className={`space-y-3 ${automation.enabled ? '' : 'opacity-60'}`}>
        {rules.length === 0 ? (
          <div className="p-6 rounded-2xl bg-zinc-50 dark:bg-[#1E1E1E] text-center text-sm text-zinc-500 dark:text-zinc-400">
            {t('Нет сценариев. Создайте первое правило ниже.')}
          </div>
        ) : (
          rules.map((rule) => {
            const expanded = expandedRuleId === rule.id;
            const issue=ruleIssue(rule,expanded)
            const lastAt = lastTriggeredMap[rule.id];
            const isSpeedTrigger = rule.trigger === 'speed_above' || rule.trigger === 'speed_below';
            return (
              <div
                key={rule.id}
                className="rounded-2xl bg-zinc-50/90 dark:bg-[#1E1E1E] overflow-hidden car-transition"
              >
                <div className="p-3.5 sm:p-4 flex items-center gap-3">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      rule.enabled && automation.enabled
                        ? 'bg-[var(--accent-color)]/15 text-[var(--accent-color)]'
                        : 'bg-zinc-200/70 dark:bg-white/[0.06] text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {renderTriggerIcon(rule.trigger)}
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedRuleId(expanded ? null : rule.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {rule.name}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                      <span className="truncate max-w-full">
                        {issue||(isSpeedTrigger?((rule.trigger==='speed_above'?'> ':'< ')+showSpeed(rule.triggerValue??15)):describeAutomationTrigger(rule))}
                      </span>
                      <ArrowRight className="w-3 h-3 shrink-0 opacity-60" />
                      <span className="truncate max-w-full font-medium text-zinc-800 dark:text-zinc-200">
                        {rule.actions.map(describeAutomationAction).join(' · ')}
                      </span>
                    </div>
                    {lastAt && (
                      <div className="mt-0.5 text-[10px] font-mono-tabular text-zinc-500 dark:text-zinc-400">
                        {t(
                          'Сработало в {}',
                          new Date(lastAt).toLocaleTimeString(getAppLocale(), {
                            hour: '2-digit',
                            minute: '2-digit',
                          }),
                        )}
                      </div>
                    )}
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {onRunRuleNow && (
                      <button
                        type="button"
                        disabled={!!issue} onClick={() => onRunRuleNow(rule.id)}
                        aria-label={t('Проверить сценарий')}
                        title={t('Проверить сценарий')}
                        className="w-9 h-9 rounded-xl flex items-center justify-center bg-zinc-200/70 dark:bg-white/[0.06] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300/80 dark:hover:bg-white/[0.12] car-transition cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setExpandedRuleId(expanded ? null : rule.id)}
                      aria-label={expanded ? t('Свернуть') : t('Настроить сценарий')}
                      className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] car-transition cursor-pointer"
                    >
                      {expanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={rule.enabled}
                      aria-label={rule.name}
                      onClick={() =>
                        updateRule(rule.id, (r) => ({ ...r, enabled: !r.enabled }))
                      }
                      className="p-1 cursor-pointer shrink-0"
                    >
                      <ToggleTrack checked={rule.enabled} disabled={false} />
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="px-3.5 sm:px-4 pb-4 pt-3 border-t border-zinc-200/70 dark:border-white/[0.06] space-y-4">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        {t('Название')}
                      </span>
                      <input
                        type="text"
                        value={rule.name}
                        maxLength={64}
                        onChange={(e) =>
                          updateRule(rule.id, (r) => ({ ...r, name: e.target.value }))
                        }
                        className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#141416] text-sm text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-white/10 focus:outline-none focus:border-[var(--accent-color)]"
                      />
                    </label>

                    <div className="space-y-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                        {t('Если')}
                      </span>
                      <SettingsChoice
                        value={rule.trigger}
                        onValue={choice=> {
                          const nextTrigger = choice as AutomationTriggerType;
                          updateRule(rule.id, (r) => ({
                            ...r,
                            trigger: nextTrigger, parameter:undefined,
                            triggerValue:
                              nextTrigger === 'speed_above' || nextTrigger === 'speed_below'
                                ? r.triggerValue ?? 15
                                : undefined,
                          }));
                        }}
                        className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#141416] text-sm text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-white/10 focus:outline-none focus:border-[var(--accent-color)] cursor-pointer"
                      >
                        {getTriggerOptions().map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </SettingsChoice>
                      {['bt_named','bt_left','wifi_named','zone_in','zone_out','fuel_low','external_in'].includes(rule.trigger)&&
                        <input className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#141416] text-sm text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-white/10 focus:outline-none focus:border-[var(--accent-color)]" maxLength={160} value={rule.parameter??''}
                          placeholder={rule.trigger.startsWith('bt_')?t('Имя или адрес Bluetooth'):rule.trigger.startsWith('zone_')?t('Широта, долгота, радиус в метрах'):rule.trigger==='wifi_named'?'SSID':rule.trigger==='fuel_low'?'15 %':t('Имя события')}
                          onChange={e=>{const parameter=e.target.value;updateRule(rule.id,r=>({...r,parameter}))}}/>}

                      {rule.trigger.startsWith('zone_')&&<SettingsChoice className="w-full rounded-xl px-3 py-2 bg-zinc-100 dark:bg-white/10" value="" onValue={choice=>{
                        const parameter=choice
                        updateRule(rule.id,r=>({...r,parameter}))
                      }}>
                        <option disabled value="">{t('Выбрать место')}</option>
                        {nav?.hasFix&&<option value={[nav.fix.latitude,nav.fix.longitude,300].join(',')}>{t('Текущие координаты GPS')}</option>}
                        {places.map(p=><option key={p.id} value={[p.lat,p.lng,300].join(',')}>{p.label}</option>)}
                      </SettingsChoice>}
                      {issue&&<p className="text-xs text-amber-600 dark:text-amber-400" role="alert">{issue}</p>}
                      {isSpeedTrigger && (
                        <div className="pt-1 space-y-1.5">
                          <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-300">
                            <span>{t('Порог скорости')}</span>
                            <span className="font-mono-tabular font-semibold">
                              {showSpeed(rule.triggerValue??15)}
                            </span>
                          </div>
                          <ToggleSlider
                            min={5}
                            max={160}
                            step={5}
                            value={rule.triggerValue ?? 15}
                            onChange={(val) =>
                              updateRule(rule.id, (r) => ({ ...r, triggerValue: val }))
                            }
                            ariaLabel={t('Порог скорости')}
                            size="sm"
                          />
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                          {t('То')}
                        </span>
                        {rule.actions.length < 4 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateRule(rule.id, (r) => ({
                                ...r,
                                actions: [...r.actions, { type: 'dim_extras' }],
                              }))
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-color)] hover:opacity-80 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{t('Добавить действие')}</span>
                          </button>
                        )}
                      </div>

                      <div className="space-y-2">
                        {rule.actions.map((action, idx) => (
                          <div
                            key={`${rule.id}-act-${idx}`}
                            className="p-2.5 rounded-xl bg-white dark:bg-[#141416] border border-zinc-200/80 dark:border-white/8 space-y-2"
                          >
                            <div className="flex items-center gap-2">
                              <SettingsChoice
                                value={action.type}
                                onValue={choice=>
                                  handleActionTypeChange(
                                    rule,
                                    idx,
                                    choice as AutomationActionType,
                                  )
                                }
                                className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-[#1E1E1E] text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none cursor-pointer"
                              >
                                {getActionOptions().map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </SettingsChoice>
                              {rule.actions.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateRule(rule.id, (r) => ({
                                      ...r,
                                      actions: r.actions.filter((_, i) => i !== idx),
                                    }))
                                  }
                                  aria-label={t('Удалить действие')}
                                  className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>

                            {['launch_pkg','audio_source','park_time','external_out'].includes(action.type)&&
                              <input className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#141416] text-sm text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-white/10 focus:outline-none focus:border-[var(--accent-color)]" maxLength={160} value={action.parameter??''}
                                placeholder={action.type==='launch_pkg'?'com.google.android.apps.maps':action.type==='audio_source'?'bluetooth / usb / local / fm':action.type==='park_time'?'30 min':'tasker / macrodroid / automate → tasker:park'}
                                onChange={e=>{const parameter=e.target.value;updateRule(rule.id,r=>({...r,actions:r.actions.map((a,i)=>idx===i?{...a,parameter}:a)}))}}/>}
                            {action.type === 'set_brightness' && (
                              <div className="flex items-center gap-3 px-0.5">
                                <span className="text-xs text-zinc-500 dark:text-zinc-400 shrink-0">
                                  {t('Яркость')}
                                </span>
                                <ToggleSlider
                                  min={5}
                                  max={100}
                                  step={5}
                                  value={action.value ?? 25}
                                  onChange={(val) =>
                                    updateRule(rule.id, (r) => ({
                                      ...r,
                                      actions: r.actions.map((a, i) =>
                                        i === idx ? { ...a, value: val } : a,
                                      ),
                                    }))
                                  }
                                  ariaLabel={t('Яркость')}
                                  size="sm"
                                  className="flex-1"
                                />
                                <span className="font-mono-tabular text-xs font-semibold text-zinc-800 dark:text-zinc-200 w-9 text-right shrink-0">
                                  {action.value ?? 25}%
                                </span>
                              </div>
                            )}

                            {action.type === 'set_volume' && (
                              <div className="flex items-center gap-3 px-0.5">
                                <span className="text-xs text-zinc-500 dark:text-zinc-400 shrink-0">
                                  {t('Громкость')}
                                </span>
                                <ToggleSlider
                                  min={0}
                                  max={100}
                                  step={5}
                                  value={action.value ?? 40}
                                  onChange={(val) =>
                                    updateRule(rule.id, (r) => ({
                                      ...r,
                                      actions: r.actions.map((a, i) =>
                                        i === idx ? { ...a, value: val } : a,
                                      ),
                                    }))
                                  }
                                  ariaLabel={t('Громкость')}
                                  size="sm"
                                  className="flex-1"
                                />
                                <span className="font-mono-tabular text-xs font-semibold text-zinc-800 dark:text-zinc-200 w-9 text-right shrink-0">
                                  {action.value ?? 40}%
                                </span>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => handleDeleteRule(rule.id)}
                        className={`h-9 px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer car-transition ${
                          confirmDeleteId === rule.id
                            ? 'bg-red-600 text-white'
                            : 'text-red-600 dark:text-red-400 hover:bg-red-500/10'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>
                          {confirmDeleteId === rule.id
                            ? t('Нажмите ещё раз для удаления')
                            : t('Удалить сценарий')}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {rules.length < 20 && (
        <button
          type="button"
          onClick={handleAddRule}
          className="w-full min-h-[48px] rounded-2xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 hover:border-[var(--accent-color)] hover:text-[var(--accent-color)] text-zinc-600 dark:text-zinc-300 text-sm font-semibold inline-flex items-center justify-center gap-2 car-transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{t('Новый сценарий')}</span>
        </button>
      )}
    </div>
  );
};
