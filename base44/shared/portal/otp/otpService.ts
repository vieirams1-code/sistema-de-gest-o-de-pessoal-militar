import { base44EmailProvider } from './providers/base44EmailProvider.ts';
import { resendEmailProvider } from './providers/resendEmailProvider.ts';
import { evolutionWhatsAppProvider, normalizeWhatsAppNumber } from './providers/evolutionWhatsAppProvider.ts';
import { smsProvider } from './providers/smsProvider.ts';
import { generatePortalToken } from '../portalCrypto.ts';

export interface PortalAuthConfigData {
  [key: string]: any;
  email_enabled: boolean;
  sms_enabled: boolean;
  whatsapp_enabled: boolean;
  email_provider: string;
  sms_provider: string;
  whatsapp_provider: string;
  allow_channel_choice: boolean;
  default_channel: string;
  otp_ttl_seconds: number;
  otp_resend_seconds: number;
  otp_max_attempts: number;
  otp_max_sends_per_hour: number;
  ativo: boolean;
}
export interface PublicMethodOption { canal: string; label: string; }

/** Sem configuração válida, não habilitar provedor ou acesso provisório. */
export const DEFAULT_AUTH_CONFIG: PortalAuthConfigData = Object.freeze({
  email_enabled: false,
  sms_enabled: false,
  whatsapp_enabled: false,
  email_provider: 'disabled',
  sms_provider: 'disabled',
  whatsapp_provider: 'disabled',
  provisional_cpf_matricula_enabled: false,
  allow_channel_choice: false,
  default_channel: 'EMAIL',
  otp_ttl_seconds: 300,
  otp_resend_seconds: 60,
  otp_max_attempts: 3,
  otp_max_sends_per_hour: 3,
  ativo: false,
});

/**
 * Normaliza uma string de CPF removendo todos os caracteres não-numéricos.
 */
export function normalizeCpf(cpfRaw: unknown): string {
  if (typeof cpfRaw !== 'string' && typeof cpfRaw !== 'number') return '';
  return String(cpfRaw).replace(/\D/g, '');
}

/**
 * Validação estrutural de CPF (11 dígitos e rejeição de sequências óbvias repetidas).
 */
export function isValidCpf(cpf: string): boolean {
  if (!cpf || cpf.length !== 11 || !/^\d{11}$/.test(cpf)) return false;
  // Rejeita sequências de dígitos repetidos (ex: 00000000000, 11111111111)
  if (/^(\d)\1{10}$/.test(cpf)) return false;
  return true;
}

/**
 * Validação simples de formato de e-mail.
 */
export function isValidEmail(email: unknown): boolean {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

/**
 * Retorna o provedor de e-mail ativo conforme a configuração global.
 */
export function resolveEmailProvider(config: PortalAuthConfigData) {
  if (!config.email_enabled) return null;
  if (config.email_provider === 'resend') {
    return resendEmailProvider;
  }
  if (config.email_provider === 'base44_core') {
    return base44EmailProvider;
  }
  return base44EmailProvider; // fallback padrão
}

/**
 * Retorna o provedor de WhatsApp ativo conforme a configuração global.
 */
export function resolveWhatsAppProvider(config: PortalAuthConfigData) {
  if (!config.whatsapp_enabled) return null;
  if (config.whatsapp_provider === 'evolution_api') {
    return evolutionWhatsAppProvider;
  }
  return null;
}

/**
 * Retorna o provedor de SMS somente quando existe configuração e credencial operacional.
 */
export function resolveSmsProvider(config: PortalAuthConfigData) {
  return smsProvider.isOperational(config) ? smsProvider : null;
}

/**
 * Carrega a configuração global de autenticação com fail-safe server-side.
 */
export async function loadAuthConfig(base44Client: any): Promise<PortalAuthConfigData> {
  try {
    const PortalAuthConfig = base44Client?.asServiceRole?.entities?.PortalAuthConfig;
    if (!PortalAuthConfig) {
      return DEFAULT_AUTH_CONFIG;
    }

    // PortalAuthConfig não possui os campos "ativo" nem "updated_at": consultar por
    // eles fazia a API recusar a leitura e o portal cair nos valores padrão, exibindo
    // envio de OTP mesmo com o modo provisório (CPF + matrícula) ligado.
    let configs: any[] = [];
    try {
      configs = await PortalAuthConfig.list('-updated_date', 5, 0);
    } catch (_errLista) {
      configs = await PortalAuthConfig.list();
    }
    if (!Array.isArray(configs) || configs.length === 0) {
      return DEFAULT_AUTH_CONFIG;
    }

    if (configs.length > 1) {
      console.warn('[loadAuthConfig] Múltiplos registros de PortalAuthConfig encontrados. Utilizando o mais recente.');
    }

    const c = configs[0];
    return {
      // Mantém também as configurações funcionais do Portal (férias, cadastro etc.).
      // Antes, a normalização retornava apenas campos de OTP e descartava valores
      // como ferias_permitir_3_etapas_10d=false.
      ...c,
      id: c.id,
      provisional_cpf_matricula_enabled: c.provisional_cpf_matricula_enabled === true,
      email_enabled: typeof c.email_enabled === 'boolean' ? c.email_enabled : false,
      sms_enabled: typeof c.sms_enabled === 'boolean' ? c.sms_enabled : false,
      whatsapp_enabled: typeof c.whatsapp_enabled === 'boolean' ? c.whatsapp_enabled : true,
      email_provider: c.email_provider || (c.email_enabled ? 'base44_core' : 'disabled'),
      sms_provider: c.sms_provider || 'disabled',
      whatsapp_provider: c.whatsapp_provider || 'evolution_api',
      allow_channel_choice: typeof c.allow_channel_choice === 'boolean' ? c.allow_channel_choice : (Boolean(c.email_enabled) && Boolean(c.whatsapp_enabled)),
      default_channel: c.default_channel || (c.whatsapp_enabled !== false ? 'WHATSAPP' : 'EMAIL'),
      otp_ttl_seconds: typeof c.otp_ttl_seconds === 'number' && c.otp_ttl_seconds > 0 ? c.otp_ttl_seconds : 300,
      otp_resend_seconds: typeof c.otp_resend_seconds === 'number' && c.otp_resend_seconds > 0 ? c.otp_resend_seconds : 60,
      otp_max_attempts: typeof c.otp_max_attempts === 'number' && c.otp_max_attempts > 0 ? c.otp_max_attempts : 3,
      otp_max_sends_per_hour: typeof c.otp_max_sends_per_hour === 'number' && c.otp_max_sends_per_hour > 0 ? c.otp_max_sends_per_hour : 3,
      ativo: c.ativo !== false,
    };
  } catch (err) {
    console.error('[loadAuthConfig] Erro ao consultar PortalAuthConfig, aplicando defaults:', err);
    return DEFAULT_AUTH_CONFIG;
  }
}

/**
 * Retorna a lista pública de métodos disponíveis baseada estritamente na configuração global operacional.
 * (Anti-enumeração: não deriva dos contatos do militar específico).
 */
export function getAvailablePublicMethods(config: PortalAuthConfigData): PublicMethodOption[] {
  const metodos: PublicMethodOption[] = [];

  const emailProv = resolveEmailProvider(config);
  if (emailProv && emailProv.isOperational(config)) {
    metodos.push({ canal: 'EMAIL', label: 'E-mail cadastrado' });
  }

  const waProv = resolveWhatsAppProvider(config);
  if (waProv && waProv.isOperational(config)) {
    metodos.push({ canal: 'WHATSAPP', label: 'WhatsApp cadastrado' });
  }

  const smsProv = resolveSmsProvider(config);
  if (smsProv) {
    metodos.push({ canal: 'SMS', label: 'SMS cadastrado' });
  }

  return metodos;
}

/**
 * Seleciona o melhor endereço de e-mail do militar seguindo a prioridade:
 * 1. email_funcional válido
 * 2. email_particular válido
 */
export function resolveMilitarEmail(militar: any): { email: string | null; tipo: 'funcional' | 'particular' | null } {
  if (!militar) return { email: null, tipo: null };

  const funcional = (
    militar.email_funcional ||
    militar.email ||
    militar.contato?.email_funcional ||
    militar.dados_pessoais?.email_funcional ||
    ''
  ).trim();
  if (funcional && isValidEmail(funcional)) {
    return { email: funcional, tipo: 'funcional' };
  }

  const particular = (
    militar.email_particular ||
    militar.email_pessoal ||
    militar.contato?.email ||
    militar.contato?.email_particular ||
    militar.dados_pessoais?.email ||
    militar.dados_pessoais?.email_particular ||
    ''
  ).trim();
  if (particular && isValidEmail(particular)) {
    return { email: particular, tipo: 'particular' };
  }

  return { email: null, tipo: null };
}

/**
 * Seleciona e normaliza o número de WhatsApp/celular do militar.
 */
export function resolveMilitarTelefone(militar: any): { telefone: string | null; formatted: string | null } {
  if (!militar) return { telefone: null, formatted: null };

  const rawPhone =
    militar.telefone_celular ||
    militar.celular ||
    militar.whatsapp ||
    militar.telefone ||
    militar.telefone_recado ||
    militar.contato?.telefone ||
    militar.contato?.celular ||
    militar.dados_pessoais?.telefone ||
    militar.dados_pessoais?.celular;

  if (!rawPhone) return { telefone: null, formatted: null };

  const formatted = normalizeWhatsAppNumber(rawPhone);
  if (!formatted) return { telefone: null, formatted: null };

  return {
    telefone: String(rawPhone).trim(),
    formatted,
  };
}

/**
 * Gera um request_id criptograficamente seguro e opaco.
 */
export function generateRequestId(): string {
  return generatePortalToken(); // 256-bit CSPRNG hex string
}