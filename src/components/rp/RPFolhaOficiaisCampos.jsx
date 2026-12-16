import React from 'react';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import FormField from '@/components/militar/FormField';
import { POSTOS_GRADUACOES_HIERARQUIA } from '@/constants/postosGraduacoes';
import { CLASSIFICACOES_FOLHA_OFICIAIS, publicacaoClassificadaComoPunicao } from '@/utils/folhaAlteracaoPromocao/classificacaoOficiais';

export default function RPFolhaOficiaisCampos({ formData, handleChange, coletiva = false, disabled = false }) {
  const punicao = publicacaoClassificadaComoPunicao(formData);
  return (
    <div className="mb-4 grid gap-4 rounded-md border p-4 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor="folha-oficiais-classificacao">Enquadramento na folha de oficiais</Label>
        <Select disabled={disabled} value={formData.folha_oficiais_classificacao || 'automatico'} onValueChange={(valor) => handleChange('folha_oficiais_classificacao', valor)}>
          <SelectTrigger id="folha-oficiais-classificacao"><SelectValue /></SelectTrigger>
          <SelectContent>
            {Object.entries(CLASSIFICACOES_FOLHA_OFICIAIS).map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {punicao && !coletiva && <FormField
        label="Posto ou graduação na punição"
        name="folha_oficiais_posto_punicao"
        value={formData.folha_oficiais_posto_punicao}
        onChange={handleChange}
        type="select"
        options={POSTOS_GRADUACOES_HIERARQUIA}
        hint={formData.militar_posto ? `Posto registrado na publicação: ${formData.militar_posto}.` : ''}
      />}
    </div>
  );
}
