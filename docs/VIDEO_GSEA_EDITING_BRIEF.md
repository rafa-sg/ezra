# Ezra · montaje personal GSEA de Rafael

## Objetivo confirmado

Tomar el montaje elegido por Rafael como versión base y añadir recursos de edición sin reconstruir su discurso ni volver a los descartes de las tomas 101–108. El usuario decide las frases útiles y el orden; no inferir tartamudeos por silencios. Duración objetivo 120 segundos, sin cortar palabras para alcanzarla.

## Estado de la referencia

Referencia local recibida: VideoYo/montaje-rafael.mp4, duración 72,283719 s, 848×480 y audio. Se observaron fotogramas cada cinco segundos: cortes/encuadres de Rafael, logos cerca de 35 s y video de encuentro superpuesto cerca de 50 s. No hay revisión semántica del audio. Los cambios visuales detectados no demuestran límites de frases.

Versión experimental VideoYo/Revision/Rafael-GSEA-pausa-v02.mp4: imagen congelada con icono de pausa de 7,933333 a 8,933333 s sobre la primera transición detectada; conserva el audio continuo y la duración del montaje del propietario. Punto provisional, NO confirmado antes de «guapo». No introduce voz ni sonido nuevos, no duplica apoyos ya presentes y no modifica la base. No está integrada en una granja.

## Edición solicitada, pendiente de fijar tiempos contra la referencia

| Momento | Imagen | Audio |
| --- | --- | --- |
| Entrada | Rafael entra y se sienta; conservar naturalidad, recortar espera sobrante | Sonido original |
| Presentación | Rafael hablando; cortar antes de «guapo» | Voz original hasta ese punto |
| Interrupción | Congelar último cuadro limpio, icono de pausa breve; después acercamiento suave si hace falta | Detener audio del clip; clic breve opcional y voz propia de Rafael |
| Giro | Imagen congelada o vuelta a Rafael | «Ser emprendedor y ambicioso es fácil de decir. Yo empecé a vivirlo desde los…»; usar toma aprobada, confirmar edad |
| Primeras ventas | Scroll BB_slamdunk, publicaciones/productos; alternar pantalla completa y Rafael | Mantener su narración; silenciar audio del recurso |
| Universidad / Spotmi | Aplicación, equipo y hackathon cuando haya medios propios | Mantener frases seleccionadas por Rafael |
| Encuentro con presidente | videonayid, recorte breve durante la mención, sin recortar personas de forma arbitraria | Narración de Rafael por encima; audio del evento silenciado por defecto |
| Ministra | fotoministra, encuadre que conserve al grupo y movimiento suave opcional | Narración original |
| GSEA / cierre | Rafael a cámara, menos efectos y texto discreto | Motivación, aprendizaje y cierre en su voz |

El scroll transparente detrás de Rafael requiere una máscara de su figura. Una capa semitransparente sobre todo el cuadro también tapa su cara y no cumple el efecto. No prometer eliminación de fondo sin implementarla. Primera alternativa viable: recurso a pantalla completa mientras continúa la voz.

## Implementación propuesta en la granja de editar videos

Proyecto concreto sugerido: «Rafael · GSEA». No se ha creado aún. No mezclar con granjas de eventos ni ejecutar publicación.

1. Importar montaje base como medio propio y conservarlo intacto. Si existe un proyecto de editor exportable con rangos, importarlo; un MP4 aplanado no recupera pistas ni cortes originales exactos.
2. Añadir una línea de tiempo persistente: orden, medio por ID, entrada/salida en milisegundos, posición en montaje, pista de audio, volumen y notas. Distinguir selección humana de sugerencias automáticas. Conservar formato horizontal original salvo decisión explícita.
3. Separar pista de imagen y pista de voz. Congelar imagen sin congelar narración externa; insertar o cubrir con recursos manteniendo continuidad de voz.
4. Controles reales: dividir, entrada/salida en cuadro actual, reordenar, conservar/silenciar sonido, insertar congelación, adjuntar voz y ubicar recurso de apoyo. Mostrar duración total y desfase de audio.
5. Previsualizar el mismo plan que exporta FFmpeg. No mantener un reproductor con efectos que el MP4 no reproduce.
6. Generar versión de revisión con fuentes, rangos y huella del plan; cambios de medios, cortes, texto o audio requieren nueva revisión. Exportación manual.

## Límites actuales comprobados

- src/lib/radar/render-prototipo.ts une escenas desde el inicio de cada archivo, puede repetir videos y crea pista silenciosa. No cumple montaje con voz, cortes arbitrarios ni congelación.
- src/lib/radar/project-model.ts conserva guion y un medio por escena, pero no una línea de tiempo de pistas con entrada/salida, congelaciones o mezcla de audio.
- VideoYo/Revision/index.html es una revisión local independiente. Sus ajustes se exportan a JSON; no actualizan MP4 ni existen dentro de una granja.
- Herramientas de transcripción no disponibles en la ejecución anterior; no afirmar escucha o selección semántica realizada.

## Validación necesaria al implementar

Comprobar: conservar audio original; corte a cuadro sin palabra truncada; congelación estable con voz independiente; recurso de apoyo sin interrumpir voz; restauración de proyecto tras recarga; previsualización y MP4 coherentes; revisión invalidada tras cambio; recursos de distinta orientación sin deformación; controles por teclado y móvil. Integraciones con datos independientes en work/. Ejecutar check, build aislado y test:integration si se modifica la aplicación.

## Próximo paso

Revisar con Rafael el instante provisional de pausa y el audio que debe oírse encima. La estructura base recibida se conserva. Implementar la línea de tiempo de pistas antes de afirmar que el montaje se puede editar desde Ezra. La tabla editorial sigue siendo intención, no transcripción observada.
