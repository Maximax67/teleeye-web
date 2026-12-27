import { useState } from 'react';
import { Check, Server, X } from 'lucide-react';
import { getApi, getApiUrl, setApiUrl } from '@/api';
import { Button } from '@/ui/Button';
import { TextField } from '@/ui/TextField';

/** Collapsible "Server" box: where the API lives. Needed when the UI and the API run on different hosts. */
export function ServerSettings() {
  const [value, setValue] = useState(getApiUrl());
  const [state, setState] = useState<'idle' | 'testing' | 'ok' | 'fail'>('idle');
  const isDefault = value.replace(/\/+$/, '') === __DEFAULT_API_URL__.replace(/\/+$/, '');

  const test = async () => {
    setState('testing');
    const ok = await getApi().health(value.trim() || __DEFAULT_API_URL__);
    setState(ok ? 'ok' : 'fail');
    return ok;
  };

  return (
    <details className="text-ink-muted group text-sm">
      <summary className="hover:text-ink mx-auto flex w-fit cursor-pointer list-none items-center gap-1.5 select-none">
        <Server size={14} /> Server:{' '}
        <span className="max-w-48 truncate font-mono text-xs">{getApiUrl()}</span>
      </summary>
      <div className="bg-canvas border-line rounded-card mt-3 flex flex-col gap-3 border p-4">
        <TextField
          label="API address"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setState('idle');
          }}
          placeholder="/api or https://api.example.com"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode="url"
          hint="Leave the default unless the API runs on another address."
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" loading={state === 'testing'} onClick={() => void test()}>
            Test
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={isDefault && getApiUrl() === value}
            onClick={async () => {
              if (await test()) {
                setApiUrl(isDefault ? null : value.trim());
                setValue(getApiUrl());
              }
            }}
          >
            Save
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setApiUrl(null);
              setValue(getApiUrl());
              setState('idle');
            }}
          >
            Reset
          </Button>
          {state === 'ok' ? (
            <span className="text-success inline-flex items-center gap-1">
              <Check size={15} /> Reachable
            </span>
          ) : null}
          {state === 'fail' ? (
            <span className="text-danger inline-flex items-center gap-1">
              <X size={15} /> Not reachable
            </span>
          ) : null}
        </div>
      </div>
    </details>
  );
}
