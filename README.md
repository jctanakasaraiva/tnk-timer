# TnkTimer

Aplicação estática (HTML, CSS e JavaScript), sem backend ou processo de build. Para publicar, envie `index.html`, `styles.css` e `app.js` para a pasta pública do seu site HostGator (normalmente `public_html`) e abra o endereço no celular.

## Recursos

- Duração padrão de 60 segundos e alerta inicial em 15 segundos.
- Toque no círculo para iniciar ou reiniciar a contagem do começo; não há modo de pausa.
- Bipes dos últimos 10 segundos acelerando de 750 ms até 50 ms, no ritmo do exemplo de áudio. O alerta configurado toca três vezes.
- O som final padrão é um bip único contínuo de 880 Hz, na mesma frequência dos bipes rápidos.
- As opções de bipes finais rápidos usam o mesmo intervalo de 50 ms, tom e volume compensado dos bipes no fim da contagem.
- Controle de volume dos bipes, com compensação automática nos pulsos mais curtos.
- As configurações podem ser salvas durante a contagem. Se a duração mudar, a contagem recomeça com o novo valor; os outros ajustes entram sem reiniciar o timer.
- Ao terminar, toca o som final configurado.
- Anel verde a vermelho conforme o tempo passa e fundo alternado amarelo/vermelho nos últimos 10 segundos.
- Layout que se adapta às orientações vertical e horizontal do celular.
- Configurações de duração, alerta e som final salvas localmente no navegador.
- Opção de bip contínuo, sequência de bipes rápidos, dois bipes rápidos ou áudio próprio selecionado no dispositivo. O áudio próprio mantém o som e ritmo do arquivo, não é enviado ao site e precisa ser selecionado novamente após recarregar a página.
- Solicitação para manter a tela ativa enquanto o app está aberto.

## Compatibilidade e áudio

A tela ativa usa a Screen Wake Lock API, disponível em navegadores compatíveis e normalmente apenas em HTTPS. Em aparelhos/navegadores sem suporte, a página informa que não consegue impedir o bloqueio automático da tela; o usuário pode precisar ajustar o bloqueio automático do aparelho. O bloqueio pode ser liberado automaticamente pelo sistema quando o app vai para segundo plano.

Em navegadores que oferecem a Audio Session API, o timer declara os bipes como áudio transitório de notificação. A escolha entre alto-falante e fone continua sob controle do sistema.

Os áudios dos links de exemplo não são incluídos: a disponibilidade de um som em um site não confirma que ele seja livre para redistribuição. A opção de arquivo próprio permite usar sons que o usuário tenha direito de utilizar. Os bipes gerados pelo app não precisam de arquivos externos.

O Google Fonts é usado para a tipografia; se não houver internet, o navegador usa fontes de sistema.
