# Model Registry — manifiesto de configuración v2

## Auditoría del contrato

`AIModelVersion` conserva `architecture_config`, `input_dimensions`, `pipeline_config` y `compatibility` en JSONB. `AIModelArtifact` conserva la referencia privada R2, formato, tamaño y SHA-256. Los permisos, estados, umbral decimal, identificadores de versión y unicidad del checkpoint primario son independientes de esa información. La API carece de una operación de edición de una versión registrada. No se necesitan cambios de tablas para la nueva estructura.

El esquema Pydantic publicado originalmente permitía únicamente `unet2d` y `exp05_ct_6ch_v1`. `VersionCreate` exigía 6 canales de entrada, 1 de salida, clase `UNet2D`, dimensiones 2D divisibles por 16, un `hu_window: [min,max]`, normalización min-max, umbral binario, CT y PyTorch. Los canales base, dimensiones, rango HU, umbral, dispositivos y artefacto eran configurables. La unión de cortes y ventanas no estaba especificada y el frontend reproducía esas restricciones. JSONB puede persistir la estructura nueva, pero el esquema anterior rechazaba campos adicionales.

## Evidencia de Exp05

Se inspeccionó el paquete local `C:/Users/Eduar Garcia/Downloads/LungSeg-Exp05-v1.0` en modo lectura.

| Parámetro | Código original |
| --- | --- |
| Arquitectura | `lungseg/models/unet2d.py`, clase `UNet2D`, cuatro reducciones, canales configurables por constructor; `load_model_exp05` instancia 6→1, base 16. |
| Contexto | `lungseg/inference/exp05_engine.py`, `build_three_slice_input`: offsets -1, 0, +1, replicación del corte extremo, canales intercalados por corte. |
| Ventanas | `lungseg/preprocessing/ct_preprocessing.py`: pulmonar centro -600/ancho 1500, mediastínica centro 40/ancho 400. Límites [-1350,150] y [-160,240] HU, respectivamente. |
| Normalización | Recortar cada ventana y calcular `(HU_recortado - (centro - ancho/2))/ancho`, float32. |
| Ingesta | `lungseg/inference/dicom_loader.py`: volumen `(Z,H,W)` ordenado espacialmente, HU mediante slope/intercept, cortes 512×512, sin redimensionar. |
| Parches | `PATCH_SIZE=256`, `STRIDE=128`; posiciones 0, 128, 256 por eje para 512×512. |
| Reconstrucción | `create_weight_map`: producto exterior de Hann simétrica, piso 0.05. `predict_full_slice_exp05`: sigmoide por parche, suma de probabilidades ponderadas dividida por la suma de pesos. Rechaza píxeles sin cobertura. |
| Posprocesamiento | `lungseg/inference/study_service.py`: máscara `probabilities >= 0.5` después de combinar; probabilidad almacenada float16 después de obtener la máscara. |
| Checkpoint | `model/best_model.pth`: 23 359 398 bytes, SHA-256 comprobado mediante lectura `e7a9e843c69878d1e2b87a0949b85ba59e91409fdb0a518fe7ad0bef6c37fa5a`. El cargador usa `weights_only=True`, `safe_globals([TorchVersion])`, `model_state_dict`, `strict=True`, `eval()` e `inference_mode()`. |

Orden exacto de los seis canales: `z-1/lung`, `z-1/mediastinum`, `z/lung`, `z/mediastinum`, `z+1/lung`, `z+1/mediastinum`.

El [manifiesto reproducible EXP05-MANIFEST-V2.json](EXP05-MANIFEST-V2.json) es un ejemplo de solicitud POST completa para la familia `lungseg-unet`. `1.0.0-exp05` es una versión propuesta, no registrada en este trabajo. Se declara CPU por la evidencia previa del paquete y GPU=false porque esa compatibilidad no fue certificada. No se deduce una versión mínima de PyTorch o del worker de una sola ejecución. La clave R2 es la esperada por las reglas deterministas, sin afirmar que el objeto esté cargado o verificado.

## Contrato REST aditivo

El prefijo permanece `/api/v1`. El nuevo `GET /ai-models/capabilities` requiere ADMIN + `ai_models:read` y devuelve `RegistryResponse[RegistryCapabilities]` con los perfiles de registro de manifiestos completos. El único perfil es `unet2d`, `unet2d_ct_windowed_v2`, `schema_version=2`, `engine_key=unet2d_ct_windowed_v1`, formato `state_dict_pt` y límites declarativos de 31 cortes y 16 ventanas (496 canales como máximo). Los límites acotan el tamaño de la configuración y la generación de sus canales; no constituyen una certificación de memoria ni rendimiento del futuro worker.

`POST /ai-models/{model_id}/versions` (ADMIN + `ai_models:manage`, 201) admite dos formas. El cuerpo anterior con `exp05_ct_6ch_v1` y `hu_window` sigue validándose como hasta ahora. El nuevo `unet2d_ct_windowed_v2` requiere el esquema 2 completo. No se convierten rangos HU históricos en ventanas múltiples ni se infieren sus configuraciones faltantes. Los GET administrativos devuelven los JSONB persistidos. El GET clínico del predeterminado conserva su proyección limitada; no expone artefactos ni manifiestos técnicos.

### Validación del manifiesto v2

- Clase `UNet2D` y salidas 1, canales base positivos, coherencia entre valores externos y `architecture_config`.
- `slice_context.offsets` es una lista impar, consecutiva y centrada en cero; `boundary=replicate_edge`. `hu_windows` contiene identificadores únicos, centros finitos y anchos positivos finitos. `channel_order` debe coincidir exactamente con el producto ordenado cortes × ventanas. El número de canales debe coincidir con esa lista.
- `input_space=native_hu_zyx` y dimensiones 2D con divisibilidad 16. `required_shape` opcional exige una forma exacta y, si está presente, coincide con la recomendada. Parches rectangulares divisibles por 16 y stride positivo que no supera el parche. Las dimensiones mínima y recomendada deben quedar cubiertas por completo, sin relleno implícito. El worker valida igualmente la forma concreta del volumen antes de ejecutar.
- `normalization=clip_window_min_max_0_1`, `reconstruction` con media ponderada de probabilidades y Hann exterior con piso 0.05, `coverage=reject_uncovered`, `postprocessing=sigmoid_weighted_mean_gte_threshold`, umbral externo `default_threshold` en (0,1), máximo cuatro decimales.
- El perfil v2 admite `state_dict_pt` y `checkpoint_loader=pytorch_model_state_dict_weights_only`, dado que el cargador de referencia no implementa Safetensors. Los clientes v1 mantienen sus formatos anteriores. No se aceptan nombres de módulos, rutas ejecutables o clases arbitrarias. Se declara compatibilidad CT/PyTorch y al menos un dispositivo, y se admiten versiones mínimas opcionales de runtime.

## Interpretación por el futuro worker

`unet2d_ct_windowed_v1` identifica el protocolo del algoritmo parametrizado derivado de Exp05; se implementaron las reglas declarativas, operaciones de referencia de ventana, índices, cuadrícula y pesos. El `UNet2D` original admite canales de entrada y base parametrizables, pero el cargador `load_model_exp05` y el runner entregado codifican las constantes concretas de Exp05. Para consumir otras configuraciones, el worker integrado deberá instanciar esa arquitectura con el manifiesto, cargar de forma segura el checkpoint y ejecutar exactamente el plan validado; no debe pasar una configuración variable al runner fijo ni asumir que todas las combinaciones son técnicamente compatibles. El worker clínico, acceso dedicado del worker y verificador runtime continúan pendientes. El catálogo ofrece únicamente esta familia de algoritmo; no declara otras arquitecturas ni motores de inferencia disponibles.

El worker autorizado necesitará el detalle completo de una versión, no basta `GET /ai-models/default`. Debe validar el manifiesto v2, comprobar el objeto y el SHA-256, usar el cargador seguro con el formato declarado y comprobar estrictamente los parámetros y formas del `state_dict`, dispositivos y versiones mínimas. El contrato de verificación runtime futura exige una huella SHA-256 del manifiesto canónico coincidente con la huella de registro. Ante discrepancias debe rechazar la ejecución. No se implementó una ruta que permita a un cliente declarar `runtime_verified`.

Para v2, el registro guarda `configuration_sha256` en `verification_summary` sobre el payload canónico (JSON UTF-8 con claves ordenadas, separadores compactos, valores normalizados Pydantic, sin null y umbral con cuatro decimales). Incluye la configuración y el checkpoint. La verificación de almacenamiento revalida los datos y exige la huella original, sin sustituirla. Activación y elección del predeterminado requieren además `runtime_configuration_sha256` igual a esa huella, `runtime_verified`, verificación de almacenamiento y checkpoint primario verificado. Una modificación posterior de datos invalida la elegibilidad; no existe edición de manifiestos a través de la API. Un acceso privilegiado directo a la base de datos queda fuera de esta protección de aplicación.

## Frontend y compatibilidad de despliegue

El wizard conserva sus tres pasos, React Hook Form y Zod, consulta el catálogo backend y bloquea los registros si el servidor aún no anuncia el perfil v2. Permite configurar los cortes, ventanas, identificadores, centros y anchos, dimensiones, geometría, parchado, stride, umbral y compatibilidad. El orden y número de canales se calculan a partir de cortes y ventanas. La revisión muestra los parámetros completos; el detalle administrativo también representa ambos formatos sin exponer metadatos privados.

1. Publicar primero el backend coordinadamente, después de revisar pruebas y cambios locales. No ejecutar migraciones nuevas para esta función; comprobar que el esquema está en la revisión existente del Model Registry. Realizar la verificación de contrato por GET de OpenAPI y capacidades.
2. Publicar después el frontend y comprobar que la selección del perfil se habilita. Si el backend anterior sigue respondiendo, el wizard permanece bloqueado. No registrar el manifiesto durante esas comprobaciones.
3. Completar el worker y la verificación técnica de la configuración exacta antes de solicitar autorización separada para registrar el checkpoint real, subirlo o activarlo. Las versiones heredadas requieren un nuevo registro con manifiesto completo si se pretende consumirlas mediante el protocolo v2.

La validación de esta tarea se realizó mediante código del paquete original, fixtures, tests locales, MSW y PostgreSQL aislado. No se ejecutó la inferencia sobre imágenes clínicas ni se hicieron escrituras en infraestructura productiva.

## Resultados de validación

| Comprobación | Resultado |
| --- | --- |
| Ruff check y Ruff format | Aprobados (132 archivos). |
| Pytest unitario/HTTP | 285/285 aprobadas. Se excluyó la colección de integración de esta ejecución para impedir que su carga de `.env` contaminara las pruebas de Settings. |
| PostgreSQL Model Registry | 10/10 aprobadas en `TEST_DATABASE_URL`, endpoint Neon comprobado distinto del productivo, con esquemas temporales aislados. Incluye round-trip JSONB, huella y rechazo de cambios, permisos y concurrencia anteriores. |
| TypeScript y ESLint | Aprobados. |
| Vitest completo | 255/255 aprobadas en 34 archivos (49 Model Registry), con AUTH, pacientes y fotografías. |
| Vite | Compilación aprobada (1788 módulos). |
| Chrome headless local | Exp05 sin scroll del contenido en escritorio 1366×768 y 1280×720; contenido desplazable en 390×844 y 375×667, controles visibles y cero desbordamiento horizontal. El servidor de prueba rechazaba cualquier escritura y recibió cero. |

El alcance de PostgreSQL fue la integración y persistencia del registro; las pruebas de otros módulos se cubrieron con la suite unitaria/HTTP y Vitest. La validación clínica y ejecución del worker quedan pendientes de sus fases correspondientes.
