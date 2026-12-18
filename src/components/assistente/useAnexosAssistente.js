import { useCallback, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useToast } from '@/components/ui/use-toast';

export const MAX_ANEXOS = 3;
export const MAX_TAMANHO_MB = 10;

/** Upload e controle dos anexos enviados ao assistente. */
export default function useAnexosAssistente() {
  const [anexos, setAnexos] = useState([]);
  const [carregando, setCarregando] = useState(false);
  const { toast } = useToast();

  const anexar = useCallback(async (arquivosBrutos) => {
    const arquivos = [...(arquivosBrutos || [])];
    if (!arquivos.length) return;

    const espaco = MAX_ANEXOS - anexos.length;
    if (espaco <= 0) {
      toast({ title: `Máximo de ${MAX_ANEXOS} arquivos por pedido.`, variant: 'destructive' });
      return;
    }

    const pretendidos = arquivos.slice(0, espaco);
    const aceitos = pretendidos.filter((arquivo) => arquivo.size <= MAX_TAMANHO_MB * 1024 * 1024);
    if (aceitos.length < pretendidos.length) {
      toast({ title: `Cada arquivo deve ter até ${MAX_TAMANHO_MB} MB.`, variant: 'destructive' });
    }
    if (!aceitos.length) return;

    setCarregando(true);
    try {
      const enviados = [];
      for (const arquivo of aceitos) {
        const resposta = await base44.integrations.Core.UploadPrivateFile({ file: arquivo });
        const fileUri = resposta?.file_uri;
        if (fileUri) enviados.push({ file_uri: fileUri, file_name: arquivo.name, tipo: arquivo.type });
      }
      if (enviados.length) setAnexos((atuais) => [...atuais, ...enviados].slice(0, MAX_ANEXOS));
    } catch (error) {
      toast({ title: 'Não foi possível anexar o arquivo', description: error?.message, variant: 'destructive' });
    } finally {
      setCarregando(false);
    }
  }, [anexos, toast]);

  const remover = useCallback((fileUri) => {
    setAnexos((atuais) => atuais.filter((anexo) => anexo.file_uri !== fileUri));
  }, []);

  const limpar = useCallback(() => setAnexos([]), []);

  return { anexos, carregando, anexar, remover, limpar };
}