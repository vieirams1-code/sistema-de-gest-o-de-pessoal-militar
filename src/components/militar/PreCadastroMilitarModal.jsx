import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import PhotoUpload from '@/components/militar/PhotoUpload';
import { useCurrentUser } from '@/components/auth/useCurrentUser';
import { criarMilitarComMatricula } from '@/services/militarIdentidadeService';
import { garantirImplantacaoHistoricoComportamento } from '@/services/justicaDisciplinaService';
import { getMilitarId } from '@/services/conferenciaMilitarService';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  UserPlus,
} from 'lucide-react';

const POSTOS_GRADUACOES = [
  { value: 'Coronel', label: 'Coronel (Cel)', grupo: 'Oficiais' },
  { value: 'Tenente Coronel', label: 'Tenente Coronel (TC)', grupo: 'Oficiais' },
  { value: 'Major', label: 'Major (Maj)', grupo: 'Oficiais' },
  { value: 'Capitão', label: 'Capitão (Cap)', grupo: 'Oficiais' },
  { value: '1º Tenente', label: '1º Tenente (1º Ten)', grupo: 'Oficiais' },
  { value: '2º Tenente', label: '2º Tenente (2º Ten)', grupo: 'Oficiais' },
  { value: 'Aspirante', label: 'Aspirante (Asp Of)', grupo: 'Oficiais' },
  { value: 'Subtenente', label: 'Subtenente (ST)', grupo: 'Praças' },
  { value: '1º Sargento', label: '1º Sargento (1º Sgt)', grupo: 'Praças' },
  { value: '2º Sargento', label: '2º Sargento (2º Sgt)', grupo: 'Praças' },
  { value: '3º Sargento', label: '3º Sargento (3º Sgt)', grupo: 'Praças' },
  { value: 'Cabo', label: 'Cabo (CB)', grupo: 'Praças' },
  { value: 'Soldado', label: 'Soldado (SD)', grupo: 'Praças' },
];

const FORM_INICIAL = {
  foto: '',
  nome_completo: '',
  cpf: '',
  matricula: '',
  sexo: '',
  posto_graduacao: '',
};

const onlyDigits = (value = '') => String(value).replace(/\D/g, '');

const formatarCPF = (value = '') => {
  const digits = onlyDigits(value).slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
};

const formatarMatricula = (value = '') => {
  const digits = onlyDigits(value).slice(0, 9);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}-${digits.slice(6)}`;
};

const cpfValido = (value = '') => {
  const digits = onlyDigits(value);
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;

  const calcularDigito = (base, fator) => {
    let total = 0;
    for (let i = 0; i < base.length; i += 1) {
      total += Number(base[i]) * (fator - i);
    }
    const resto = (total * 10) % 11;
    return resto === 10 ? 0 : resto;
  };

  const primeiro = calcularDigito(digits.slice(0, 9), 10);
  const segundo = calcularDigito(digits.slice(0, 10), 11);
  return primeiro === Number(digits[9]) && segundo === Number(digits[10]);
};

function validarFormulario(form) {
  if (!form.nome_completo.trim() || form.nome_completo.trim().length < 5) {
    return 'Informe o nome completo do militar.';
  }
  if (!cpfValido(form.cpf)) return 'Informe um CPF válido.';
  if (onlyDigits(form.matricula).length !== 9) return 'A matrícula deve conter 9 dígitos.';
  if (!form.sexo) return 'Selecione o sexo.';
  if (!form.posto_graduacao) return 'Selecione o posto ou graduação.';
  return '';
}

export default function PreCadastroMilitarModal({ open, onOpenChange, onCriado }) {
  const { user, isAdmin, subgrupamentoId, subgrupamentoTipo } = useCurrentUser();
  const [form, setForm] = useState(FORM_INICIAL);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [criado, setCriado] = useState(null);
  const [avisoSolicitacao, setAvisoSolicitacao] = useState('');

  const handleChange = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setErro('');
  };

  const fechar = (aberto) => {
    if (!aberto && salvando) return;
    if (!aberto) {
      setForm(FORM_INICIAL);
      setErro('');
      setCriado(null);
      setAvisoSolicitacao('');
    }
    onOpenChange?.(aberto);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const mensagem = validarFormulario(form);
    if (mensagem) {
      setErro(mensagem);
      return;
    }

    setSalvando(true);
    setErro('');
    try {
      const payload = {
        foto: form.foto || '',
        nome_completo: form.nome_completo.trim(),
        cpf: onlyDigits(form.cpf),
        matricula: onlyDigits(form.matricula),
        sexo: form.sexo,
        posto_graduacao: form.posto_graduacao,
        status_cadastro: 'Ativo',
        situacao_militar: 'Ativa',
      };

      // Gestor de escopo limitado: o pré-cadastro nasce na sua estrutura,
      // como no cadastro manual, para não ficar fora da sua visão.
      if (!isAdmin && subgrupamentoId) {
        payload.subgrupamento_id = subgrupamentoId;
        payload.subgrupamento_nome = user?.subgrupamento_nome || '';
        payload.estrutura_id = subgrupamentoId;
        payload.estrutura_nome = user?.subgrupamento_nome || '';
        payload.estrutura_tipo = subgrupamentoTipo || '';
      }

      const militar = await criarMilitarComMatricula(payload, { origemRegistro: 'pre_cadastro' });

      const militarId = getMilitarId(militar);

      if (militarId) {
        try {
          await garantirImplantacaoHistoricoComportamento({
            militarId,
            comportamentoAtual: 'Bom',
            origemTipo: 'Militar',
            origemId: militarId,
            createdBy: user?.email || '',
          });
        } catch (_e) {}

        try {
          const resposta = await base44.functions.invoke('solicitacoesCadastraisGateway', {
            action: 'CRIAR_DIRETA',
            militar_id: militarId,
          });
          if (!resposta?.data?.ok) {
            throw new Error(resposta?.data?.error || 'Solicitação não confirmada pelo servidor.');
          }
        } catch (errorSolicitacao) {
          setAvisoSolicitacao(
            errorSolicitacao?.message
              || 'O militar foi criado, mas a solicitação de Atualização Cadastral não pôde ser registrada.',
          );
        }
      }

      setCriado({
        nome: militar?.nome_completo || form.nome_completo.trim(),
        matricula: formatarMatricula(form.matricula),
        cpf: formatarCPF(form.cpf),
      });
      onCriado?.();
    } catch (error) {
      setErro(error?.message || 'Não foi possível concluir o pré-cadastro.');
    } finally {
      setSalvando(false);
    }
  };

  const portalUrl = typeof window !== 'undefined' ? `${window.location.origin}/portal` : '/portal';

  return (
    <Dialog open={open} onOpenChange={fechar}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[#1e3a5f]">
            <UserPlus className="w-5 h-5" />
            Pré-cadastro de Militar
          </DialogTitle>
          <DialogDescription>
            Cadastro mínimo para liberar o acesso ao Portal do Militar e à Atualização Cadastral.
          </DialogDescription>
        </DialogHeader>

        {criado ? (
          <div className="space-y-5 pt-2">
            <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
              <div className="text-sm text-emerald-900">
                <p className="font-semibold">Pré-cadastro concluído.</p>
                <p className="mt-1">
                  {criado.nome} — matrícula {criado.matricula}
                </p>
                <p className="mt-1 text-emerald-800">
                  Solicitação de Atualização Cadastral registrada para análise do RH.
                </p>
              </div>
            </div>

            {avisoSolicitacao && (
              <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
                <p>{avisoSolicitacao}</p>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 space-y-2">
              <p className="font-semibold text-slate-800">Acesso do militar</p>
              <p>
                O militar entra no Portal do Militar com <strong>CPF</strong> e <strong>matrícula</strong>, sem conta
                de usuário no SGP, e encontra a atualização cadastral aberta para preencher os demais dados.
              </p>
              <a
                href={portalUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#1e3a5f] font-semibold hover:underline"
              >
                Abrir Portal do Militar
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="flex justify-end">
              <Button onClick={() => fechar(false)} className="bg-[#1e3a5f] hover:bg-[#2d4a6f] text-white">
                Concluir
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-[9rem_1fr] gap-5">
              <div className="flex justify-center sm:justify-start">
                <PhotoUpload value={form.foto} onChange={handleChange} />
              </div>

              <div className="space-y-4">
                <div>
                  <Label htmlFor="pre-nome">Nome completo *</Label>
                  <Input
                    id="pre-nome"
                    value={form.nome_completo}
                    onChange={(e) => handleChange('nome_completo', e.target.value)}
                    placeholder="Nome completo do militar"
                    autoComplete="off"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="pre-cpf">CPF *</Label>
                    <Input
                      id="pre-cpf"
                      value={form.cpf}
                      onChange={(e) => handleChange('cpf', formatarCPF(e.target.value))}
                      placeholder="000.000.000-00"
                      inputMode="numeric"
                    />
                  </div>
                  <div>
                    <Label htmlFor="pre-matricula">Matrícula *</Label>
                    <Input
                      id="pre-matricula"
                      value={form.matricula}
                      onChange={(e) => handleChange('matricula', formatarMatricula(e.target.value))}
                      placeholder="000.000-000"
                      inputMode="numeric"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label>Sexo *</Label>
                <Select value={form.sexo} onValueChange={(v) => handleChange('sexo', v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Masculino">Masculino</SelectItem>
                    <SelectItem value="Feminino">Feminino</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Posto / Graduação *</Label>
                <Select
                  value={form.posto_graduacao}
                  onValueChange={(v) => handleChange('posto_graduacao', v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    {POSTOS_GRADUACOES.filter((p) => p.grupo === 'Oficiais').map((p) => (
                      <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                    ))}
                    {POSTOS_GRADUACOES.filter((p) => p.grupo === 'Praças').map((p) => (
                      <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <p className="text-xs text-slate-500">
              Os demais dados (contato, endereço, filiação, documentos) ficam a cargo do próprio militar no Portal.
            </p>

            {erro && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{erro}</span>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => fechar(false)} disabled={salvando}>
                Cancelar
              </Button>
              <Button type="submit" disabled={salvando} className="bg-[#1e3a5f] hover:bg-[#2d4a6f] text-white">
                {salvando ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4 mr-2" />
                    Criar pré-cadastro
                  </>
                )}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}