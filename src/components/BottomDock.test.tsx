// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BottomDock } from './BottomDock';
import { setLanguage } from '../utils/i18n';

describe('BottomDock context menu and slot replacement', () => {
  beforeEach(async () => {
    await setLanguage('ru');
  });

  it('omits "Сменить иконку" and replaces the top-most slot in place instead of shifting items down', () => {
    const onChangeDock = vi.fn();

    render(
      <BottomDock
        activeScreen="home"
        dockPosition="left"
        dockStyle="m3-expressive"
        dockApps={['settings', 'navi', 'media', 'apps']}
        maxDockApps={8}
        volume={50}
        onDockAction={vi.fn()}
        onChangeDock={onChangeDock}
        onBackHome={vi.fn()}
        onVolumeDelta={vi.fn()}
      />,
    );

    const settingsBtn = screen.getByRole('button', { name: 'Настройки' });
    fireEvent.contextMenu(settingsBtn);

    expect(screen.queryByRole('menuitem', { name: 'Сменить иконку' })).not.toBeInTheDocument();

    const replaceMenuItem = screen.getByRole('menuitem', { name: 'Сменить приложение' });
    fireEvent.click(replaceMenuItem);

    const dialog = screen.getByRole('dialog', { name: 'Выбор программы' });
    expect(dialog).toBeInTheDocument();

    const phoneChoice = screen.getByRole('button', { name: /Телефон/i });
    fireEvent.click(phoneChoice);

    expect(onChangeDock).toHaveBeenCalledTimes(1);
    expect(onChangeDock).toHaveBeenCalledWith(
      ['phone', 'navi', 'media', 'apps'],
      undefined,
    );
  });
});
