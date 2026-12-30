import React from 'react';
import FormField from '@/components/militar/FormField';
import { POSTOS_GRADUACOES_HIERARQUIA } from '@/constants/postosGraduacoes';
import { publicacaoClassificadaComoPunicao } from '@/utils/folhaAlteracaoPromocao/classificacaoOficiais';

// O enquadramento na Folha de Alteração de Oficiais é sempre derivado do tipo da
// publicação. Este bloco só pede o posto quando o ato é uma punição disciplinar.
export default function RPFolhaOficiaisCampos({ formData, handleChange, coletiva = false }) {
  if (coletiva || !publicacaoClassificadaComoPunicao(formData)) return null;
  return (
    <div className="mb-4 rounded-md border p-4">
      <FormField
        label="Posto ou graduação na punição"
        name="folha_oficiais_posto_punicao"
        value={formData.folha_oficiais_posto_punicao}
        onChange={handleChange}
        type="select"
        options={POSTOS_GRADUACOES_HIERARQUIA}
        hint={formData.militar_posto ? `Posto registrado na publicação: ${formData.militar_posto}.` : ''}
      />
    </div>
  );
}