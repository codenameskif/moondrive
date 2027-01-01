import { Children, isValidElement, type ReactNode, type OptionHTMLAttributes } from 'react';
import { CustomSelect } from './CustomSelect';

// Keep dynamic groups, disabled options and numeric values in the same order as the settings schema.
export function SettingsChoice({
  children,
  value,
  onValue,
  disabled,
  className,
  'aria-label': label,
}: {
  children: ReactNode;
  value: string | number;
  onValue: (value: string) => void;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
}) {
  const options = Children.toArray(children).flatMap((child) => {
    if (!isValidElement<OptionHTMLAttributes<HTMLOptionElement>>(child)) return [];
    const props = child.props;
    const text = Children.toArray(props.children).join('');
    return [{ value: String(props.value ?? text), label: text, disabled: props.disabled }];
  });
  return (
    <div className={'min-w-0 max-w-full ' + (className ?? '')}>
      <CustomSelect
        size="sm"
        value={String(value)}
        options={options}
        onChange={onValue}
        ariaLabel={label}
        disabled={disabled}
      />
    </div>
  );
}
