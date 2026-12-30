import React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import MilitarSelector from '@/components/atestado/MilitarSelector';

const STATUS = ['Aguardando Nota', 'Aguardando Publicação', 'Publicado'];

export default function CorrecaoPublicacaoCampos({ form, onChange, onMilitarSelect }) {
  return (
    <div className="space-y-5">
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-1">
          <Label>Tipo da publicação</Label>
          <Input value={form.tipo || ''} onChange={(e) => onChange('tipo', e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label>Status</Label>
          <Select value={form.status || 'Aguardando Nota'} onValueChange={(valor) => onChange('status', valor)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {STATUS.map((status) => <SelectItem key={status} value={status}>{status}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>Data da publicação</Label>
          <Input type="date" value={form.data_publicacao || ''} onChange={(e) => onChange('data_publicacao', e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label>Número do BG/BR</Label>
          <Input value={form.numero_bg || ''} onChange={(e) => onChange('numero_bg', e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label>Data do BG</Label>
          <Input type="date" value={form.data_bg || ''} onChange={(e) => onChange('data_bg', e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label>Edição DOEMS</Label>
          <Input value={form.doems_edicao_numero || ''} onChange={(e) => onChange('doems_edicao_numero', e.target.value)} />
        </div>
      </div>

      <div className="space-y-1">
        <Label>Nota para BG</Label>
        <Textarea rows={2} value={form.nota_para_bg || ''} onChange={(e) => onChange('nota_para_bg', e.target.value)} />
      </div>

      <div className="space-y-1">
        <Label>Texto de Publicação (texto integral do boletim)</Label>
        <Textarea
          rows={14}
          className="font-mono text-xs leading-5"
          value={form.texto_publicacao || ''}
          onChange={(e) => onChange('texto_publicacao', e.target.value)}
        />
        <p className="text-xs text-slate-500">
          O texto salvo aqui é preservado integralmente e não é regenerado pelo template.
        </p>
      </div>

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
        <MilitarSelector
          value={form.militar_id || ''}
          onChange={onChange}
          onMilitarSelect={onMilitarSelect}
          opcional
        />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-1 md:col-span-2">
          <Label>Nome do curso</Label>
          <Input value={form.curso_nome || ''} onChange={(e) => onChange('curso_nome', e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label>Instituição promotora</Label>
          <Input value={form.curso_instituicao || ''} onChange={(e) => onChange('curso_instituicao', e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label>Carga horária</Label>
          <Input value={form.curso_carga_horaria || ''} onChange={(e) => onChange('curso_carga_horaria', e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label>Início do curso</Label>
          <Input type="date" value={form.curso_data_inicio || ''} onChange={(e) => onChange('curso_data_inicio', e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label>Término do curso</Label>
          <Input type="date" value={form.curso_data_fim || ''} onChange={(e) => onChange('curso_data_fim', e.target.value)} />
        </div>
        <div className="space-y-1 md:col-span-2">
          <Label>Título do trabalho profissional</Label>
          <Input value={form.trabalho_profissional_titulo || ''} onChange={(e) => onChange('trabalho_profissional_titulo', e.target.value)} />
        </div>
      </div>

      <div className="space-y-1">
        <Label>Observações</Label>
        <Textarea rows={3} value={form.observacoes || ''} onChange={(e) => onChange('observacoes', e.target.value)} />
      </div>
    </div>
  );
}