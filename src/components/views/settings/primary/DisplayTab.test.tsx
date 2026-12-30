// @vitest-environment jsdom
import React, { useState } from 'react';
import { render, fireEvent } from '@testing-library/react';
import { expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../../../data/defaults';
import type { LauncherSettings } from '../../../../types/launcher';
import { DisplayTab } from './DisplayTab';

it('selects Signature, Obsidian and Vision independently of wallpaper, mode and layout', () => {
  function Harness() {
    const [settings, setSettings] = useState<LauncherSettings>({
      ...DEFAULT_SETTINGS,
      themeSettings: {...DEFAULT_SETTINGS.themeSettings, backgroundStyle:'kitsune', mode:'dark'},
    });
    return <><DisplayTab settings={settings} isDark={true} nightReason="" onUpdateSettings={setSettings}/>
      <output data-testid="profile">{JSON.stringify(settings)}</output></>;
  }
  const {container, getByTestId} = render(<Harness/>);
  const before = JSON.parse(getByTestId('profile').textContent!);
  for (const theme of ['signature','obsidian','vision']) {
    const option = container.querySelector('[data-interface-theme-option="'+theme+'"]')!;
    fireEvent.click(option);
    expect(option).toHaveAttribute('aria-pressed','true');
    const profile = JSON.parse(getByTestId('profile').textContent!);
    expect(profile).toEqual({...before, themeSettings:{...before.themeSettings,interfaceTheme:theme}});
  }
});
