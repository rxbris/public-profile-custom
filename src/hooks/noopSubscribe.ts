/**
 * Assinatura vazia para useSyncExternalStore quando o valor só precisa ser lido no cliente
 * (sem mudar depois): evita divergência de hidratação sem useEffect + setState.
 */
export const noopSubscribe = () => () => {};
