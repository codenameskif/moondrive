import { createContext, useContext } from 'react';
import type { AdaptiveRuntime } from '../hooks/useAdaptiveRuntime';
export const AdaptiveContext = createContext<AdaptiveRuntime|null>(null);
export function useAdaptive() {return useContext(AdaptiveContext);}
