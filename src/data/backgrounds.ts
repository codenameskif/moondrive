import type { BackgroundStyle } from '../types/launcher';
import { t } from '../utils/i18n';

export const backgroundCatalog = () =>
  [
    {
      id: 'dragon' as BackgroundStyle,
      title: t('Дракон'),
      desc: t('Тушь, волны и коралловый акцент'),
    },
    {
      id: 'kitsune' as BackgroundStyle,
      title: t('Кицунэ'),
      desc: t('Девятихвостая лиса, Фудзи и тории'),
    },
    {
      id: 'crane' as BackgroundStyle,
      title: t('Журавль'),
      desc: t('Сакура, Фудзи и красное солнце'),
    },
    {
      id: 'redmoon' as BackgroundStyle,
      title: t('Красная луна'),
      desc: t('Горные вершины над облаками'),
    },
    {
      id: 'sakura' as BackgroundStyle,
      title: t('Сакура'),
      desc: t('Цветущие ветви и пагода в тумане'),
    },
    {
      id: 'orbit' as BackgroundStyle,
      title: t('Орбита'),
      desc: t('Сферические орбиты и спутники'),
    },
    {
      id: 'aero' as BackgroundStyle,
      title: t('Аэродинамика'),
      desc: t('Потоки, дуги и сетка'),
    },
    {
      id: 'wave' as BackgroundStyle,
      title: t('Волокно'),
      desc: t('Волновые нити и частицы'),
    },
    {
      id: 'circuit' as BackgroundStyle,
      title: t('Микросхема'),
      desc: t('Трассы платы и контакты'),
    },
    {
      id: 'topo' as BackgroundStyle,
      title: t('Топография'),
      desc: t('Контуры рельефа карты'),
    },
    {
      id: 'hex' as BackgroundStyle,
      title: t('Соты'),
      desc: t('Гексагональная решётка'),
    },
    {
      id: 'radar' as BackgroundStyle,
      title: t('Радар'),
      desc: t('Сканирующие кольца и пеленг'),
    },
    {
      id: 'horizon' as BackgroundStyle,
      title: t('Горизонт'),
      desc: t('Перспектива трассы и маячки'),
    },
  ] as const;
