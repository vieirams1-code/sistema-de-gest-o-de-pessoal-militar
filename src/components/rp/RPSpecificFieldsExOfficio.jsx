import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import FormField from '@/components/militar/FormField';
import { ATA_JISO_TARS_LABEL, ATA_JISO_TARS_PLACEHOLDER } from '@/components/atestado/ataJisoLabels';
import { FINALIDADES_JISO, FINALIDADES_JISO_COM_ATESTADO } from '@/components/atestado/jisoFinalidades';
export default function RPSpecificFieldsExOfficio({
  tipoRegistro,
  formData,
  handleChange,
  camposCustom,
  setCamposCustom,
  tiposCustom,
  atestadosMilitar,
  todasPublicacoesFormatadas,
  publicacoesElegiveis,
  formatarDataExtenso,
  periodosAquisitivosMilitar = [],
  descontosFeriasMilitar = [],
  onEditarTextoManualmente,
}) {
  const [textoProprioAberto, setTextoProprioAberto] = useState(false);
  const publicacoesDisponiveis = publicacoesElegiveis || todasPublicacoesFormatadas.filter(p => p.numero_bg && p.data_bg);

  switch (tipoRegistro) {

    case 'Elogio Individual':
      return (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
          <h3 className="text-lg font-semibold text-[#1e3a5f] mb-4">Elogio Individual</h3>
          <div className="space-y-4">
            <div>
              <Label>Texto Complemento</Label>
              <Textarea
                value={formData.texto_complemento}
                onChange={(e) => handleChange('texto_complemento', e.target.value)}
                className="mt-1.5"
                rows={4}
                placeholder="pela dedicação e esforço demonstrados..."
              />
            </div>
          </div>
        </div>
      );

    case 'Curso de Extensão ou Especialização':
    case 'Curso de Graduação ou Pós-Graduação':
      return (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
          <h3 className="text-lg font-semibold text-[#1e3a5f] mb-1">{tipoRegistro}</h3>
          <p className="text-sm text-slate-500 mb-4">
            Preencha conforme o certificado. O sistema monta o texto do BG; se a publicação já existe no SIP, use o texto pronto.
          </p>
          <div className="space-y-4">
            <FormField
              label="Nome do curso"
              name="curso_nome"
              value={formData.curso_nome}
              onChange={handleChange}
              placeholder="Ex: Busca e Resgate em Estruturas Colapsadas"
              required
            />
            <FormField
              label="Instituição promotora"
              name="curso_instituicao"
              value={formData.curso_instituicao}
              onChange={handleChange}
              placeholder="Ex: Secretaria Nacional de Segurança Pública (SENASP)"
              required
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <FormField
                label="Início do curso"
                name="curso_data_inicio"
                value={formData.curso_data_inicio}
                onChange={handleChange}
                type="date"
                required
              />
              <FormField
                label="Término do curso"
                name="curso_data_fim"
                value={formData.curso_data_fim}
                onChange={handleChange}
                type="date"
                required
              />
              <FormField
                label="Carga horária (horas-aula)"
                name="curso_carga_horaria"
                value={formData.curso_carga_horaria}
                onChange={handleChange}
                placeholder="Ex: 60"
                required
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4">
              <div>
                <p className="text-sm font-medium text-slate-700">Texto pronto do SIP</p>
                <p className="text-xs text-slate-500">
                  Use quando a publicação já está no SIP e basta registrá-la aqui.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setTextoProprioAberto((prev) => !prev)}
              >
                {textoProprioAberto ? 'Ocultar texto pronto' : 'Colar texto do SIP'}
              </Button>
            </div>

            {textoProprioAberto && (
              <div>
                <Label>Texto da publicação</Label>
                <Textarea
                  value={formData.texto_publicacao || ''}
                  onChange={(e) => {
                    onEditarTextoManualmente?.();
                    handleChange('texto_publicacao', e.target.value);
                  }}
                  className="mt-1.5"
                  rows={6}
                  placeholder="Cole aqui o texto exatamente como consta no SIP..."
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  O texto colado substitui o texto gerado pelo template.
                </p>
              </div>
            )}
          </div>
        </div>
      );

    case 'Melhoria de Comportamento':
      return (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
          <h3 className="text-lg font-semibold text-[#1e3a5f] mb-4">Melhoria de Comportamento</h3>
          <div className="space-y-4">
            <FormField
              label="Data da Melhoria"
              name="data_melhoria"
              value={formData.data_melhoria}
              onChange={handleChange}
              type="date"
              required
            />
            <div>
              <Label className="text-sm text-slate-700 font-medium">Comportamento Atual</Label>
              <div className="mt-1.5 px-3 py-2 border rounded-md bg-slate-50 text-slate-600 text-sm">
                {formData.comportamento_atual || '—'}
              </div>
            </div>
            <FormField
              label="Comportamento que Ingressa / Mantém"
              name="comportamento_ingressou"
              value={formData.comportamento_ingressou}
              onChange={handleChange}
              type="select"
              options={['Excepcional', 'Ótimo', 'Bom']}
              required
            />
          </div>
        </div>
      );

    case 'Punição':
      return (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
          <h3 className="text-lg font-semibold text-[#1e3a5f] mb-4">Punição</h3>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <FormField
                label="Portaria"
                name="portaria"
                value={formData.portaria}
                onChange={handleChange}
                placeholder="001/1GBM/2025"
                required
              />
              <FormField
                label="Tipo"
                name="tipo_punicao"
                value={formData.tipo_punicao}
                onChange={handleChange}
                type="select"
                options={['Prisão', 'Detenção', 'Repreensão', 'Advertência']}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <FormField
                label="Data da Portaria"
                name="data_portaria"
                value={formData.data_portaria}
                onChange={handleChange}
                type="date"
                required
              />
              <FormField
                label="Dias"
                name="dias_punicao"
                value={formData.dias_punicao}
                onChange={handleChange}
                type="number"
              />
            </div>
            <FormField
              label="Data da Punição"
              name="data_punicao"
              value={formData.data_punicao}
              onChange={handleChange}
              type="date"
            />
            <div>
              <Label className="text-sm text-slate-700 font-medium">Comportamento Inicial</Label>
              <div className="mt-1.5 px-3 py-2 border rounded-md bg-slate-50 text-slate-600 text-sm">
                {formData.comportamento_inicial || '—'}
              </div>
            </div>
            <div>
              <Label>Itens de Enquadramento</Label>
              <Textarea
                value={formData.itens_enquadramento}
                onChange={(e) => handleChange('itens_enquadramento', e.target.value)}
                className="mt-1.5"
                rows={2}
                placeholder="3 e 5"
              />
            </div>
            <FormField
              label="Comportamento que Ingressa / Mantém"
              name="comportamento_ingresso"
              value={formData.comportamento_ingresso}
              onChange={handleChange}
              type="select"
              options={['Bom', 'Insuficiente', 'MAU']}
            />
            <FormField
              label="Graduação da Punição"
              name="graduacao_punicao"
              value={formData.graduacao_punicao}
              onChange={handleChange}
              type="select"
              options={['Leve', 'Média', 'Grave']}
            />
          </div>
        </div>
      );

    case 'Geral':
      return (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
          <h3 className="text-lg font-semibold text-[#1e3a5f] mb-4">Geral</h3>
          <div className="space-y-4">
            <FormField
              label="Subtipo Geral"
              name="subtipo_geral"
              value={formData.subtipo_geral}
              onChange={handleChange}
              placeholder="Assunto da publicação"
            />
            <FormField
              label="Data do fato"
              name="data_fato"
              value={formData.data_fato}
              onChange={handleChange}
              type="date"
            />
            <div>
              <Label>Texto para Publicação</Label>
              <Textarea
                value={formData.texto_base}
                onChange={(e) => handleChange('texto_base', e.target.value)}
                className="mt-1.5"
                rows={8}
                placeholder="Digite o texto completo da publicação..."
              />
            </div>
          </div>
        </div>
      );

    case 'Designação Provisória para Responder por Função':
    case 'Designação de Função':
    case 'Dispensa de Função':
      return (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
          <h3 className="text-lg font-semibold text-[#1e3a5f] mb-4">{formData.tipo}</h3>
          <div className="space-y-4">
            <FormField
              label="Função"
              name="funcao"
              value={formData.funcao}
              onChange={handleChange}
              placeholder="Auxiliar B1"
              required
            />
            <FormField
              label="Data de início"
              name="data_designacao"
              value={formData.data_designacao}
              onChange={handleChange}
              type="date"
              required
            />
            {tipoRegistro === 'Designação Provisória para Responder por Função' && (
              <FormField
                label="Data de fim"
                name="data_fim_designacao"
                value={formData.data_fim_designacao || ''}
                onChange={handleChange}
                type="date"
              />
            )}
          </div>
        </div>
      );

    case 'Ata JISO': {
      const mostrarAtestados = FINALIDADES_JISO_COM_ATESTADO.includes(formData.finalidade_jiso);
      const atestadosJISOPendentes = atestadosMilitar.filter(a =>
        (a.necessita_jiso || a.fluxo_homologacao === 'jiso' || Number(a.dias || 0) > 15) &&
        a.status === 'Ativo' &&
        a.status_jiso !== 'Homologado pela JISO'
      );
      const selectedIds = formData.atestados_jiso_ids || [];
      return (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
          <h3 className="text-lg font-semibold text-[#1e3a5f] mb-4">JISO</h3>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-5 space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <FormField label="Finalidade" name="finalidade_jiso" value={formData.finalidade_jiso} onChange={handleChange} type="select" options={FINALIDADES_JISO} required />
                </div>
                <div>
                  <FormField label="Seção JISO" name="secao_jiso" value={formData.secao_jiso} onChange={handleChange} placeholder="62/JISO/2025" />
                </div>
                <div>
                  <FormField label="Data da Ata" name="data_ata" value={formData.data_ata} onChange={handleChange} type="date" required />
                </div>
                <div className="col-span-2">
                  <FormField label={ATA_JISO_TARS_LABEL} name="nup" value={formData.nup} onChange={handleChange} placeholder={ATA_JISO_TARS_PLACEHOLDER} />
                </div>
                <div className="col-span-2">
                  <Label>Parecer</Label>
                  <Textarea value={formData.parecer_jiso} onChange={(e) => handleChange('parecer_jiso', e.target.value)} className="mt-1.5" rows={3} placeholder="Apto" />
                </div>
              </div>

              <hr className="border-gray-200" />

              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <Label className="block text-sm font-medium text-slate-700">Atestados vinculados à ata</Label>
                  <p className="text-xs text-slate-500 mt-1">Selecione os atestados que serão homologados por esta JISO.</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col space-y-5">
              <div className="flex-1 flex flex-col">
                <div className="flex justify-between items-end mb-2">
                  <Label className="block text-sm font-semibold text-gray-900">Atestados do militar homologados por esta JISO</Label>
                  <span className="text-xs text-emerald-600 flex items-center font-medium">Atualizado automaticamente</span>
                </div>
                <div className="w-full flex-1 min-h-[200px] border border-gray-300 rounded-md px-4 py-4 text-sm text-gray-700 bg-gray-50 outline-none">
                  {mostrarAtestados ? (
                    atestadosJISOPendentes.length === 0 ? (
                      <p className="text-sm text-slate-400">Nenhum atestado aguardando JISO.</p>
                    ) : (
                      <div className="space-y-2">
                        {atestadosJISOPendentes.map(a => (
                          <label key={a.id} className="flex items-center gap-3 p-3 border rounded-lg cursor-pointer hover:bg-slate-100 bg-white">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(a.id)}
                              onChange={e => {
                                const ids = e.target.checked ? [...selectedIds, a.id] : selectedIds.filter(id => id !== a.id);
                                handleChange('atestados_jiso_ids', ids);
                              }}
                            />
                            <span className="text-sm">{a.dias} dias — {formatarDataExtenso(a.data_inicio)} até {formatarDataExtenso(a.data_termino)} — CID: {a.cid_10 || '—'}</span>
                          </label>
                        ))}
                      </div>
                    )
                  ) : (
                    <p className="text-sm text-slate-400">A seleção de atestados é exibida para as finalidades V.A.F, LTS e Atestado de Origem. Nas demais, como LTIP, a ata é registrada sem atestado vinculado.</p>
                  )}
                </div>
              </div>

              <div className="bg-blue-50/50 border border-blue-100 rounded-lg p-4">
                <Label className="block text-sm font-medium text-blue-900 mb-2">Resumo</Label>
                <p className="text-xs text-blue-900/80">Revise a finalidade, parecer e atestados selecionados antes de salvar a publicação.</p>
              </div>
            </div>
          </div>
        </div>
      );
    }


    case 'Homologação de Atestado': {
      const atestadosCurtos = atestadosMilitar.filter(a => a.dias <= 15 && !a.homologado_comandante);
      return (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* COLUNA DA ESQUERDA (Títulos e Informações) */}
            <div className="lg:col-span-5 space-y-4">
              <div>
                <h3 className="text-lg font-semibold text-[#1e3a5f]">Homologação de Atestado Médico</h3>
                <p className="text-sm text-slate-500 mt-1">Somente atestados de até 15 dias não homologados.</p>
              </div>
            </div>

            {/* COLUNA DA DIREITA (Área de Seleção) */}
            <div className="lg:col-span-7 flex flex-col h-full">
              <div className="flex justify-between items-end mb-2">
                <label className="block text-sm font-semibold text-gray-900">Atestados Disponíveis</label>
              </div>

              {/* Container da lista de atestados */}
              <div className="w-full flex-1 min-h-[160px] border border-gray-300 rounded-md p-4 bg-gray-50">
                {atestadosCurtos.length === 0 && <p className="text-sm text-slate-400">Nenhum atestado elegível para homologação.</p>}
                {atestadosCurtos.map(a => (
                  <label key={a.id} className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg cursor-pointer bg-white hover:bg-slate-50 transition-colors shadow-sm mb-2">
                    <input
                      type="radio"
                      name="atestado_homologado"
                      checked={formData.atestado_homologado_id === a.id}
                      onChange={() => handleChange('atestado_homologado_id', a.id)}
                    />
                    <span className="text-sm">{a.dias} dias — {formatarDataExtenso(a.data_inicio)} até {formatarDataExtenso(a.data_termino)} — CID: {a.cid_10 || '—'} — {a.tipo_afastamento}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>
      );
    }

    case 'Transcrição de Documentos':
      return (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
          <h3 className="text-lg font-semibold text-[#1e3a5f] mb-4">Transcrição de Documentos</h3>
          <div className="space-y-4">
            <FormField
              label="Documento"
              name="documento"
              value={formData.documento}
              onChange={handleChange}
              placeholder="Ofício 001"
              required
            />
            <FormField
              label="Data do Documento"
              name="data_documento"
              value={formData.data_documento}
              onChange={handleChange}
              type="date"
              required
            />
            <div>
              <Label>Assunto</Label>
              <Textarea
                value={formData.assunto}
                onChange={(e) => handleChange('assunto', e.target.value)}
                className="mt-1.5"
                rows={2}
                placeholder="TESTE"
              />
            </div>
          </div>
        </div>
      );

    case 'Apostila': {
      const pubRef = publicacoesDisponiveis.find(p => p.id === formData.publicacao_referencia_id);
      return (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
          <h3 className="text-lg font-semibold text-[#1e3a5f] mb-4">Apostila</h3>
          <div className="space-y-4">
            <div>
              <Label className="text-sm font-medium text-slate-700">Publicação a Apostilar <span className="text-red-500">*</span></Label>
              <Select value={formData.publicacao_referencia_id} onValueChange={v => {
                const pub = publicacoesDisponiveis.find(p => p.id === v);
                handleChange('publicacao_referencia_id', v);
                handleChange('publicacao_referencia_origem_tipo', pub?.origem_tipo || '');
                handleChange('publicacao_referencia_tipo_label', pub?.tipo_label || '');
                handleChange('publicacao_referencia_numero_bg', pub?.numero_bg || '');
                handleChange('publicacao_referencia_data_bg', pub?.data_bg || '');
                handleChange('publicacao_referencia_nota', pub?.nota_para_bg || '');
                handleChange('texto_errado', pub?.texto_publicacao || '');
              }}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue placeholder="Selecione a publicação a corrigir..." />
                </SelectTrigger>
                <SelectContent>
                  {publicacoesDisponiveis.length === 0 && (
                    <SelectItem value="_none" disabled>Nenhuma publicação publicada encontrada para este militar</SelectItem>
                  )}
                  {publicacoesDisponiveis.map(p => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.tipo_label} — BG {p.numero_bg} ({p.data_bg ? formatarDataExtenso(p.data_bg) : ''})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {pubRef && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 space-y-1">
                <p><span className="font-medium">Publicação:</span> {pubRef.tipo_label} — {pubRef.militar_nome}</p>
                {pubRef.numero_bg && <p><span className="font-medium">BG Nº:</span> {pubRef.numero_bg} de {formatarDataExtenso(pubRef.data_bg)}</p>}
                {pubRef.nota_para_bg && <p><span className="font-medium">Nota:</span> {pubRef.nota_para_bg}</p>}
              </div>
            )}
            <div>
              <Label className="text-sm font-medium text-slate-700">Texto Errado (edite para deixar apenas a parte incorreta)</Label>
              <Textarea
                value={formData.texto_errado || ''}
                onChange={e => handleChange('texto_errado', e.target.value)}
                rows={4}
                className="mt-1.5 font-mono text-sm"
                placeholder="Cole aqui o trecho com erro..."
              />
            </div>
            <div>
              <Label className="text-sm font-medium text-slate-700">Texto Novo (correto)</Label>
              <Textarea
                value={formData.texto_novo || ''}
                onChange={e => handleChange('texto_novo', e.target.value)}
                rows={4}
                className="mt-1.5"
                placeholder="Digite o texto correto..."
              />
            </div>
          </div>
        </div>
      );
    }

    case 'Tornar sem Efeito': {
      const pubRefTSE = publicacoesDisponiveis.find(p => p.id === formData.publicacao_referencia_id);
      return (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
          <h3 className="text-lg font-semibold text-[#1e3a5f] mb-4">Tornar sem Efeito</h3>
          <div className="space-y-4">
            <div>
              <Label className="text-sm font-medium text-slate-700">Publicação a Tornar sem Efeito <span className="text-red-500">*</span></Label>
              <Select value={formData.publicacao_referencia_id} onValueChange={v => {
                const pub = publicacoesDisponiveis.find(p => p.id === v);
                handleChange('publicacao_referencia_id', v);
                handleChange('publicacao_referencia_origem_tipo', pub?.origem_tipo || '');
                handleChange('publicacao_referencia_tipo_label', pub?.tipo_label || '');
                handleChange('publicacao_referencia_numero_bg', pub?.numero_bg || '');
                handleChange('publicacao_referencia_data_bg', pub?.data_bg || '');
                handleChange('publicacao_referencia_nota', pub?.nota_para_bg || '');
                handleChange('militar_id', pub?.militar_id || formData.militar_id);
                handleChange('militar_nome', pub?.militar_nome || formData.militar_nome);
                handleChange('militar_posto', pub?.militar_posto || formData.militar_posto);
                handleChange('militar_matricula', pub?.militar_matricula || formData.militar_matricula);
              }}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue placeholder="Selecione a publicação a tornar sem efeito..." />
                </SelectTrigger>
                <SelectContent>
                  {publicacoesDisponiveis.length === 0 && (
                    <SelectItem value="_none" disabled>Nenhuma publicação publicada encontrada para este militar</SelectItem>
                  )}
                  {publicacoesDisponiveis.map(p => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.tipo_label} — BG {p.numero_bg} ({p.data_bg ? formatarDataExtenso(p.data_bg) : ''})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {pubRefTSE && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 space-y-1">
                <p><span className="font-medium">Publicação:</span> {pubRefTSE.tipo_label} — {pubRefTSE.militar_nome}</p>
                {pubRefTSE.numero_bg && <p><span className="font-medium">BG Nº:</span> {pubRefTSE.numero_bg} de {formatarDataExtenso(pubRefTSE.data_bg)}</p>}
                {pubRefTSE.nota_para_bg && <p><span className="font-medium">Nota:</span> {pubRefTSE.nota_para_bg}</p>}
                {pubRefTSE.texto_publicacao && (
                  <div className="mt-2">
                    <p className="font-medium mb-1">Texto original:</p>
                    <p className="italic text-red-600 line-clamp-3">{pubRefTSE.texto_publicacao}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      );
    }

    default: {
      const tipoCustom = tiposCustom.find(t => t.nome === tipoRegistro);
      if (tipoCustom) {
        return (
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
            <h3 className="text-lg font-semibold text-[#1e3a5f] mb-4">{tipoCustom.nome}</h3>
            <div className="space-y-4">
              {(tipoCustom.campos || []).map((campo) => (
                <div key={campo.chave}>
                  <Label className="text-sm font-medium text-slate-700">
                    {campo.label}{campo.obrigatorio && <span className="text-red-500 ml-1">*</span>}
                  </Label>
                  {campo.tipo === 'textarea' ? (
                    <Textarea
                      className="mt-1.5"
                      value={camposCustom[campo.chave] || ''}
                      onChange={e => setCamposCustom(prev => ({ ...prev, [campo.chave]: e.target.value }))}
                      rows={3}
                    />
                  ) : (
                    <Input
                      className="mt-1.5"
                      type={campo.tipo === 'date' ? 'date' : campo.tipo === 'number' ? 'number' : 'text'}
                      value={camposCustom[campo.chave] || ''}
                      onChange={e => setCamposCustom(prev => ({ ...prev, [campo.chave]: e.target.value }))}
                      required={campo.obrigatorio}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      }
      return null;
    }
  }
}