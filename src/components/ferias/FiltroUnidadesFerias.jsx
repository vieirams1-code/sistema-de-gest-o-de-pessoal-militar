import { Button } from '@/components/ui/button';
import MultiSelectFiltro from '@/components/militar/MultiSelectFiltro';
import { Star } from 'lucide-react';

/**
 * Filtro por unidades das telas de Férias, com salvamento manual do padrão
 * do usuário. A seleção só vira padrão quando o usuário aciona o botão.
 */
export default function FiltroUnidadesFerias({
  opcoes = [],
  unidades = [],
  onChange,
  onSalvarPadrao,
  salvando = false,
  padraoAlterado = false,
  temPadraoSalvo = false,
  carregando = false,
  className = '',
  triggerClassName = 'h-10 w-full bg-white',
}) {
  const options = opcoes.map((unidade) => ({ value: unidade, label: unidade }));

  return (
    <div className={className}>
      <MultiSelectFiltro
        label="Unidades"
        placeholder="Todas as unidades"
        options={options}
        value={unidades}
        onChange={onChange}
        triggerClassName={triggerClassName}
        popoverClassName="min-w-[20rem]"
      />
      <div className="mt-1.5 flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs text-slate-600 hover:text-[#1e3a5f]"
          disabled={carregando || salvando || !padraoAlterado}
          onClick={onSalvarPadrao}
        >
          <Star className="w-3.5 h-3.5" />
          {salvando ? 'Salvando…' : 'Salvar como padrão'}
        </Button>
        {!padraoAlterado && temPadraoSalvo && (
          <span className="text-[11px] text-slate-500">
            Padrão salvo: {unidades.length} unidade(s)
          </span>
        )}
      </div>
    </div>
  );
}