// The map's language. Chosen with --language, kept in floorplan/config.json (the map folder ignores itself in git),
// English when neither says. Labels are keyed by their English text, so a missing translation is the English one.
import fs from 'node:fs';
import path from 'node:path';

export const LANGUAGES = { en: 'English', fr: 'French', es: 'Spanish', de: 'German', ja: 'Japanese', zh: 'Simplified Chinese' };
const COLUMNS = ['fr', 'es', 'de', 'ja', 'zh'];

// [English, fr, es, de, ja, zh]
const TABLE = [
  // header and views
  ['Health', 'Santé', 'Salud', 'Zustand', 'ヘルス', '健康'],
  ['Review', 'Revue', 'Revisión', 'Prüfung', 'レビュー', '评审'],
  ['Design review', 'Revue de conception', 'Revisión de diseño', 'Entwurfsprüfung', '設計レビュー', '设计评审'],
  ['Screens', 'Écrans', 'Pantallas', 'Seiten', '画面', '页面'],
  ['Start here', 'Commencer ici', 'Empezar aquí', 'Hier starten', 'ここから', '从这里开始'],
  ['Explore', 'Explorer', 'Explorar', 'Erkunden', '探索', '探索'],
  ['Export', 'Exporter', 'Exportar', 'Export', '書き出し', '导出'],
  ['More', 'Plus', 'Más', 'Mehr', 'その他', '更多'],
  ['Settings', 'Réglages', 'Ajustes', 'Einstellungen', '設定', '设置'],
  ['Keyboard shortcuts', 'Raccourcis clavier', 'Atajos de teclado', 'Tastenkürzel', 'キーボードショートカット', '键盘快捷键'],
  ['What’s new', 'Nouveautés', 'Novedades', 'Neuigkeiten', '更新情報', '新功能'],
  ['About Floorplan', 'À propos de Floorplan', 'Acerca de Floorplan', 'Über Floorplan', 'Floorplanについて', '关于 Floorplan'],
  ['Flows', 'Parcours', 'Flujos', 'Abläufe', 'フロー', '流程'],
  ['Structural', 'Structure', 'Estructura', 'Struktur', '構造', '结构'],
  ['Domain', 'Métier', 'Dominio', 'Domäne', '業務', '业务'],
  ['Map view', 'Vue de la carte', 'Vista del mapa', 'Kartenansicht', 'マップ表示', '地图视图'],
  ['Business domains', 'Domaines métier', 'Dominios de negocio', 'Geschäftsbereiche', '業務ドメイン', '业务领域'],
  ['Overview', 'Aperçu', 'Resumen', 'Überblick', '概要', '概览'],
  // Blueprint / Real app (ui/47-plan-gap.js)
  ['Real app', 'Appli réelle', 'App real', 'Echte App', '実際のアプリ', '实际应用'],
  ['Blueprint or real app', 'Plan ou appli réelle', 'Plano o app real', 'Bauplan oder echte App', '設計図か実際のアプリか', '蓝图或实际应用'],
  ['Planned from {file}.', 'Planifié à partir de {file}.', 'Planificado a partir de {file}.', 'Geplant nach {file}.', '{file} をもとに計画。', '根据 {file} 规划。'],
  ['This compares names and addresses: it shows what exists, not whether it works.', 'La comparaison porte sur les noms et les adresses : elle montre ce qui existe, pas si cela fonctionne.', 'Compara nombres y direcciones: muestra lo que existe, no si funciona.', 'Verglichen werden Namen und Adressen: Es zeigt, was da ist, nicht ob es funktioniert.', '名前とアドレスの比較です。存在するかどうかを示し、動くかどうかは示しません。', '此处比较名称和地址：只显示是否存在，不代表能否正常工作。'],
  ['{n} of {total}', '{n} sur {total}', '{n} de {total}', '{n} von {total}', '{total} 件中 {n} 件', '{n} / {total}'],
  ['planned files exist', 'fichiers prévus existent', 'archivos previstos existen', 'geplante Dateien sind da', '計画したファイルが存在', '个计划文件已存在'],
  ['planned endpoints exist', 'points d’accès prévus existent', 'endpoints previstos existen', 'geplante Endpunkte sind da', '計画したエンドポイントが存在', '个计划端点已存在'],
  ['built, but not in the plan', 'construits, mais absents du plan', 'construidos, pero fuera del plan', 'gebaut, aber nicht im Plan', '作られたが計画にないもの', '已构建但不在计划中'],
  ['Built, but not in the plan', 'Construit, mais absent du plan', 'Construido, pero fuera del plan', 'Gebaut, aber nicht im Plan', '作られたが計画にない', '已构建但不在计划中'],
  ['Endpoints the plan keeps for some people that look open to anyone: {n}.', 'Points d’accès que le plan réserve à certaines personnes et qui semblent ouverts à tous : {n}.', 'Endpoints que el plan reserva a algunas personas y que parecen abiertos a cualquiera: {n}.', 'Endpunkte, die laut Plan nur für bestimmte Personen sind, aber für alle offen wirken: {n}.', '計画では一部の人だけのはずが、誰でも使えるように見えるエンドポイント: {n}。', '计划仅供部分人使用、但看起来对所有人开放的端点：{n}。'],
  ['The plan keeps this for some people, but it looks open to anyone.', 'Le plan le réserve à certaines personnes, mais il semble ouvert à tous.', 'El plan lo reserva a algunas personas, pero parece abierto a cualquiera.', 'Laut Plan nur für bestimmte Personen, wirkt aber für alle offen.', '計画では一部の人だけのはずですが、誰でも使えるように見えます。', '计划仅供部分人使用，但看起来对所有人开放。'],
  ['Only what’s missing', 'Seulement ce qui manque', 'Solo lo que falta', 'Nur was fehlt', '足りないものだけ', '仅显示缺失项'],
  ['Everything in the plan exists.', 'Tout ce que prévoit le plan existe.', 'Todo lo del plan existe.', 'Alles aus dem Plan ist da.', '計画のすべてが存在します。', '计划中的内容均已存在。'],
  ['Exists', 'Existe', 'Existe', 'Vorhanden', '存在', '已存在'],
  ['Partly there', 'En partie', 'En parte', 'Teilweise da', '一部あり', '部分完成'],
  ['In another place', 'Ailleurs que prévu', 'En otro lugar', 'An anderer Stelle', '別の場所', '在其他位置'],
  ['Not built yet', 'Pas encore construit', 'Aún sin construir', 'Noch nicht gebaut', 'まだない', '尚未构建'],
  ['now in {file}', 'maintenant dans {file}', 'ahora en {file}', 'jetzt in {file}', '現在は {file}', '现位于 {file}'],
  ['{n} more not listed.', '{n} de plus non affichés.', '{n} más sin mostrar.', '{n} weitere nicht aufgeführt.', 'ほか {n} 件は非表示。', '另有 {n} 项未列出。'],
  ['Progress', 'Avancement', 'Progreso', 'Fortschritt', '進み具合', '进度'],
  ['Plan and real app', 'Plan et appli réelle', 'Plano y app real', 'Plan und echte App', '計画と実際のアプリ', '计划与实际应用'],
  ['Not in the plan', 'Hors du plan', 'Fuera del plan', 'Nicht im Plan', '計画にない', '不在计划中'],
  ['Unassigned', 'Non classé', 'Sin asignar', 'Nicht zugeordnet', '未分類', '未分配'],
  ['{n} of {total} files', '{n} fichiers sur {total}', '{n} de {total} archivos', '{n} von {total} Dateien', 'ファイル {total} 件中 {n} 件', '{n} / {total} 个文件'],
  ['{n} of {total} endpoints', '{n} points d’accès sur {total}', '{n} de {total} endpoints', '{n} von {total} Endpunkten', 'エンドポイント {total} 件中 {n} 件', '{n} / {total} 个端点'],
  ['{n} of {total} planned files', '{n} fichiers prévus sur {total}', '{n} de {total} archivos previstos', '{n} von {total} geplanten Dateien', '計画したファイル {total} 件中 {n} 件', '{n} / {total} 个计划文件'],
  ['{n} missing', '{n} manquants', '{n} por hacer', '{n} fehlen', '{n} 件なし', '缺 {n} 个'],
  ['Pick out on the map', 'Faire ressortir sur la carte', 'Resaltar en el mapa', 'Auf der Karte hervorheben', '地図で目立たせる', '在地图上突出显示'],
  ['Request what’s missing', 'Demander ce qui manque', 'Pedir lo que falta', 'Fehlendes anfordern', '足りないものを依頼', '请求缺失部分'],
  ['Request to build what’s missing', 'Demande pour construire ce qui manque', 'Petición para construir lo que falta', 'Auftrag, Fehlendes zu bauen', '足りないものを作る依頼', '构建缺失部分的请求'],
  ['Prepares a request to copy. It doesn’t build anything itself.', 'Prépare une demande à copier. Rien n’est construit ici.', 'Prepara una petición para copiar. No construye nada por sí mismo.', 'Bereitet einen Auftrag zum Kopieren vor. Hier wird nichts gebaut.', 'コピー用の依頼文を用意します。ここでは何も作りません。', '生成可复制的请求，本身不会构建任何内容。'],
  ['Planned files that exist', 'Fichiers prévus qui existent', 'Archivos previstos que existen', 'Geplante Dateien, die da sind', '存在する計画ファイル', '已存在的计划文件'],
  ['Planned endpoints that exist', 'Points d’accès prévus qui existent', 'Endpoints previstos que existen', 'Geplante Endpunkte, die da sind', '存在する計画エンドポイント', '已存在的计划端点'],
  ['Files not in the plan', 'Fichiers hors du plan', 'Archivos fuera del plan', 'Dateien, die nicht im Plan sind', '計画にないファイル', '不在计划中的文件'],
  ['Planned as', 'Prévu ici', 'Previsto en', 'Geplant als', '計画上の場所', '计划位置'],
  ['Now in', 'Se trouve ici', 'Está en', 'Jetzt in', '現在の場所', '当前位置'],
  ['Not counted here', 'Non compté ici', 'No se cuenta aquí', 'Hier nicht gezählt', 'ここでは数えないもの', '此处不计入'],
  ['Outside services, with nothing of yours to build: {names}.', 'Services externes, rien à construire de votre côté : {names}.', 'Servicios externos, sin nada tuyo que construir: {names}.', 'Externe Dienste, für die du nichts baust: {names}.', '外部サービス（作るものはありません）: {names}。', '外部服务，无需自行构建：{names}。'],
  ['On the map, with no files in the plan: {names}.', 'Sur la carte, sans fichier dans le plan : {names}.', 'En el mapa, sin archivos en el plan: {names}.', 'Auf der Karte, ohne Dateien im Plan: {names}.', '地図にあるが計画にファイルがないもの: {names}。', '在地图上但计划中没有文件：{names}。'],
  ['Nothing is built yet.', 'Rien n’est encore construit.', 'Aún no hay nada construido.', 'Noch ist nichts gebaut.', 'まだ何も作られていません。', '尚未构建任何内容。'],
  ['Nothing is built yet. The dashed cards are what the plan says will be here.', 'Rien n’est encore construit. Les cartes en pointillés montrent ce que le plan prévoit ici.', 'Aún no hay nada construido. Las tarjetas discontinuas son lo que el plan prevé aquí.', 'Noch ist nichts gebaut. Die gestrichelten Karten zeigen, was der Plan hier vorsieht.', 'まだ何も作られていません。点線のカードは、計画でここに入るものです。', '尚未构建任何内容。虚线卡片是计划中将出现在此处的部分。'],
  // View menu and Settings page (ui/65-settings.js)
  ['View', 'Vue', 'Vista', 'Ansicht', '表示', '视图'],
  ['Layout', 'Disposition', 'Disposición', 'Anordnung', '配置', '布局'],
  ['Cards', 'Cartes', 'Tarjetas', 'Karten', 'カード', '卡片'],
  ['Connection lines', 'Lignes de connexion', 'Líneas de conexión', 'Verbindungslinien', '接続線', '连接线'],
  ['Highlight', 'Mettre en avant', 'Resaltar', 'Hervorheben', '強調', '突出显示'],
  ['Legend', 'Légende', 'Leyenda', 'Legende', '凡例', '图例'],
  ['All settings', 'Tous les réglages', 'Todos los ajustes', 'Alle Einstellungen', 'すべての設定', '所有设置'],
  ['Back to map', 'Retour à la carte', 'Volver al mapa', 'Zurück zur Karte', '地図に戻る', '返回地图'],
  ['Appearance', 'Apparence', 'Apariencia', 'Aussehen', '外観', '外观'],
  ['Map', 'Carte', 'Mapa', 'Karte', '地図', '地图'],
  ['Panels', 'Panneaux', 'Paneles', 'Bereiche', 'パネル', '面板'],
  ['About', 'À propos', 'Acerca de', 'Über', 'このアプリについて', '关于'],
  ['Theme', 'Thème', 'Tema', 'Design', 'テーマ', '主题'],
  ['Auto follows your device', 'Auto suit votre appareil', 'Auto sigue tu dispositivo', 'Auto folgt deinem Gerät', '自動は端末の設定に従います', '自动跟随设备设置'],
  ['Auto', 'Auto', 'Auto', 'Auto', '自動', '自动'],
  ['Light', 'Clair', 'Claro', 'Hell', 'ライト', '浅色'],
  ['Dark', 'Sombre', 'Oscuro', 'Dunkel', 'ダーク', '深色'],
  ['Map style', 'Style de carte', 'Estilo del mapa', 'Kartenstil', '地図のスタイル', '地图样式'],
  ['Dotted background', 'Fond en pointillés', 'Fondo de puntos', 'Gepunkteter Hintergrund', 'ドットの背景', '点状背景'],
  ['On', 'Oui', 'Sí', 'An', 'オン', '开'],
  ['Off', 'Non', 'No', 'Aus', 'オフ', '关'],
  ['Shown', 'Affiché', 'Visible', 'Sichtbar', '表示', '显示'],
  ['Hidden', 'Masqué', 'Oculto', 'Ausgeblendet', '非表示', '隐藏'],
  ['Detailed', 'Détaillées', 'Detalladas', 'Ausführlich', '詳細', '详细'],
  ['Names only', 'Noms seuls', 'Solo nombres', 'Nur Namen', '名前のみ', '仅名称'],
  ['Always', 'Toujours', 'Siempre', 'Immer', '常に', '始终'],
  ['On hover', 'Au survol', 'Al pasar el ratón', 'Beim Zeigen', 'ポイント時', '悬停时'],
  ['Details panel', 'Panneau de détails', 'Panel de detalles', 'Detailbereich', '詳細パネル', '详情面板'],
  ['Closed', 'Fermé', 'Cerrado', 'Geschlossen', '閉じる', '关闭'],
  ['Ask bar', 'Barre de questions', 'Barra de preguntas', 'Fragenleiste', '質問バー', '提问栏'],
  ['Plainest map', 'Carte la plus simple', 'Mapa más simple', 'Schlichteste Karte', '最もシンプルな地図', '最简地图'],
  ['Back to normal', 'Revenir à la normale', 'Volver a lo normal', 'Zurück zu normal', '通常に戻す', '恢复正常'],
  ['What’s missing, on the real app', 'Ce qui manque, sur l’appli réelle', 'Lo que falta, en la app real', 'Was fehlt, in der echten App', '実際のアプリに足りないもの', '实际应用中的缺失部分'],
  ['What wasn’t planned, on the blueprint', 'Ce qui n’était pas prévu, sur le plan', 'Lo no previsto, en el plano', 'Ungeplantes, im Bauplan', '設計図に計画外のもの', '蓝图中的计划外内容'],
  // search and tooltips
  ['Search files, routes, modules', 'Rechercher fichiers, routes, modules', 'Buscar archivos, rutas, módulos', 'Dateien, Routen, Module suchen', 'ファイル、ルート、モジュールを検索', '搜索文件、路由、模块'],
  ['Search by name, description, path or route…', 'Rechercher par nom, description, chemin ou route…', 'Buscar por nombre, descripción, ruta…', 'Nach Name, Beschreibung, Pfad oder Route suchen…', '名前、説明、パス、ルートで検索…', '按名称、描述、路径或路由搜索…'],
  ['Ask anything about this codebase…', 'Posez une question sur ce code…', 'Pregunta lo que quieras sobre este código…', 'Frag etwas zu diesem Code…', 'このコードについて質問…', '询问有关此代码库的任何问题…'],
  ['Up one level (Backspace)', 'Remonter d’un niveau (Retour arrière)', 'Subir un nivel (Retroceso)', 'Eine Ebene höher (Rücktaste)', '1つ上へ (Backspace)', '上一级 (Backspace)'],
  ['Up one level', 'Remonter d’un niveau', 'Subir un nivel', 'Eine Ebene höher', '1つ上へ', '上一级'],
  ['Connection types', 'Types de liens', 'Tipos de conexión', 'Verbindungsarten', '接続の種類', '连接类型'],
  ['Toggle details (P)', 'Afficher les détails (P)', 'Mostrar detalles (P)', 'Details umschalten (P)', '詳細の表示切替 (P)', '显示/隐藏详情 (P)'],
  ['Toggle details', 'Afficher les détails', 'Mostrar detalles', 'Details umschalten', '詳細の表示切替', '显示/隐藏详情'],
  ['navigate', 'naviguer', 'navegar', 'navigieren', '移動', '导航'],
  ['open', 'ouvrir', 'abrir', 'öffnen', '開く', '打开'],
  ['close', 'fermer', 'cerrar', 'schließen', '閉じる', '关闭'],
  ['Open', 'Ouvrir', 'Abrir', 'Öffnen', '開く', '打开'],
  ['Drag to resize', 'Glisser pour redimensionner', 'Arrastrar para redimensionar', 'Zum Ändern der Größe ziehen', 'ドラッグしてサイズ変更', '拖动以调整大小'],
  ['Pick a screen of the app to see everything behind it', 'Choisissez un écran pour voir tout ce qu’il y a derrière', 'Elige una pantalla para ver todo lo que hay detrás', 'Wähle eine Seite, um alles dahinter zu sehen', '画面を選ぶと裏側の全体が見られます', '选择一个页面，查看其背后的一切'],
  ['A one-minute tour of this codebase', 'Une visite d’une minute de ce code', 'Un recorrido de un minuto por este código', 'Eine einminütige Tour durch diesen Code', '1分でわかるコードのツアー', '一分钟了解此代码库'],
  // roles and filters
  ['Show connections', 'Afficher les liens', 'Mostrar conexiones', 'Verbindungen zeigen', '接続を表示', '显示连接'],
  ['View as', 'Voir en mode', 'Ver como', 'Ansicht als', '表示モード', '查看方式'],
  ['Learn', 'Apprendre', 'Aprender', 'Lernen', '学習', '学习'],
  ['Deep Dive', 'Approfondi', 'A fondo', 'Vertiefung', '詳細', '深入'],
  ['The big picture, no code detail', 'La vue d’ensemble, sans détail de code', 'La visión general, sin detalle de código', 'Das große Ganze, ohne Code-Details', '全体像のみ、コード詳細なし', '整体概况，不含代码细节'],
  ['Plain words, with patterns explained', 'Mots simples, motifs expliqués', 'Palabras sencillas, con patrones explicados', 'Einfache Worte, Muster erklärt', '平易な言葉とパターン解説', '通俗语言，并解释常见模式'],
  ['Endpoints, imports and developer terms', 'Endpoints, imports et termes techniques', 'Endpoints, imports y términos técnicos', 'Endpunkte, Importe und Fachbegriffe', 'エンドポイント、import、開発用語', '端点、导入与开发术语'],
  ['Diff overlay', 'Calque des changements', 'Capa de cambios', 'Änderungs-Overlay', '差分オーバーレイ', '差异叠加层'],
  ['Diff overlay (in Learn and Deep Dive)', 'Calque des changements (en Apprendre et Approfondi)', 'Capa de cambios (en Aprender y A fondo)', 'Änderungs-Overlay (in Lernen und Vertiefung)', '差分オーバーレイ（学習・詳細のみ）', '差异叠加层（仅限学习和深入）'],
  ['Uses', 'Utilise', 'Usa', 'Verwendet', '利用', '使用'],
  ['Web requests', 'Requêtes web', 'Peticiones web', 'Web-Anfragen', 'Webリクエスト', 'Web 请求'],
  ['Background jobs', 'Tâches de fond', 'Tareas en segundo plano', 'Hintergrundjobs', 'バックグラウンド処理', '后台任务'],
  // panel
  ['Depends on', 'Dépend de', 'Depende de', 'Hängt ab von', '依存先', '依赖于'],
  ['Used by', 'Utilisé par', 'Usado por', 'Verwendet von', '利用元', '被使用于'],
  ['Files', 'Fichiers', 'Archivos', 'Dateien', 'ファイル', '文件'],
  ['Endpoints', 'Endpoints', 'Endpoints', 'Endpunkte', 'エンドポイント', '端点'],
  ['Exports', 'Exports', 'Exportaciones', 'Exporte', 'エクスポート', '导出项'],
  ['Entrypoints', 'Points d’entrée', 'Puntos de entrada', 'Einstiegspunkte', 'エントリポイント', '入口'],
  ['Repositories', 'Dépôts', 'Repositorios', 'Repositorys', 'リポジトリ', '仓库'],
  ['files', 'fichiers', 'archivos', 'Dateien', 'ファイル', '文件'],
  ['lines', 'lignes', 'líneas', 'Zeilen', '行', '行'],
  ['endpoints', 'endpoints', 'endpoints', 'Endpunkte', 'エンドポイント', '端点'],
  // health
  ['What was checked', 'Ce qui a été vérifié', 'Qué se revisó', 'Was geprüft wurde', 'チェック内容', '检查内容'],
  ['Marked as not a problem', 'Marqués sans problème', 'Marcados como no problema', 'Als unproblematisch markiert', '問題なしとして記録', '已标记为非问题'],
  ['Mark as not a problem', 'Marquer sans problème', 'Marcar como no problema', 'Als unproblematisch markieren', '問題なしにする', '标记为非问题'],
  ['Copy prompt', 'Copier le prompt', 'Copiar prompt', 'Prompt kopieren', 'プロンプトをコピー', '复制提示词'],
  ['Architecture', 'Architecture', 'Arquitectura', 'Architektur', 'アーキテクチャ', '架构'],
  // export
  ['Share', 'Partager', 'Compartir', 'Teilen', '共有', '分享'],
  ['Image', 'Image', 'Imagen', 'Bild', '画像', '图片'],
  ['Vector', 'Vectoriel', 'Vectorial', 'Vektor', 'ベクター', '矢量'],
  ['Download', 'Télécharger', 'Descargar', 'Herunterladen', 'ダウンロード', '下载'],
  ['Copy command', 'Copier la commande', 'Copiar comando', 'Befehl kopieren', 'コマンドをコピー', '复制命令'],
  ['Flows and the tour', 'Parcours et visite guidée', 'Flujos y recorrido', 'Abläufe und Tour', 'フローとツアー', '流程与导览'],
  ['Notes pinned to files', 'Notes épinglées aux fichiers', 'Notas fijadas en archivos', 'An Dateien angeheftete Notizen', 'ファイルのメモ', '文件备注'],
  ['Recent work', 'Travail récent', 'Trabajo reciente', 'Letzte Arbeiten', '最近の作業', '近期工作'],
  ['Health check', 'Bilan de santé', 'Revisión de salud', 'Zustandsprüfung', 'ヘルスチェック', '健康检查'],
  ['The guided walkthroughs, including ones you requested.', 'Les visites guidées, y compris celles que vous avez demandées.', 'Los recorridos guiados, incluidos los que pediste.', 'Die geführten Abläufe, auch die von dir angefragten.', 'ガイド付きの解説（リクエスト分を含む）', '导览说明，包括你请求的内容。'],
  ['The notes shown on file cards.', 'Les notes affichées sur les fiches de fichiers.', 'Las notas que se ven en las tarjetas de archivo.', 'Die Notizen auf den Dateikarten.', 'ファイルカードに表示されるメモ', '文件卡片上显示的备注。'],
  ['What was just changed, and why.', 'Ce qui vient de changer, et pourquoi.', 'Qué acaba de cambiar y por qué.', 'Was gerade geändert wurde, und warum.', '直近の変更点と理由', '刚刚改了什么，以及原因。'],
  // lens / explore
  ['Semantic Radar', 'Radar sémantique', 'Radar semántico', 'Semantischer Radar', 'セマンティックレーダー', '语义雷达'],
  ['Click the map or drag the viewport to navigate.', 'Cliquez sur la carte ou glissez le cadre pour naviguer.', 'Haz clic en el mapa o arrastra el marco para navegar.', 'Zum Navigieren Karte anklicken oder Ausschnitt ziehen.', 'クリックまたはドラッグで移動', '点击地图或拖动视窗以导航。'],
  ['Choose a kind to reveal its traffic.', 'Choisissez un type pour voir son trafic.', 'Elige un tipo para ver su tráfico.', 'Wähle eine Art, um ihren Verkehr zu sehen.', '種類を選ぶと通信が表示されます', '选择类型以查看其流量。'],
  ['Click a start card, then an end card on the map.', 'Cliquez une fiche de départ, puis une fiche d’arrivée.', 'Haz clic en una tarjeta inicial y luego en una final.', 'Erst Startkarte, dann Zielkarte anklicken.', '始点のカード、次に終点のカードをクリック', '先点击起点卡片，再点击终点卡片。'],
  // tour
  ['Skip', 'Passer', 'Saltar', 'Überspringen', 'スキップ', '跳过'],
  ['Next', 'Suivant', 'Siguiente', 'Weiter', '次へ', '下一步'],
  ['Done', 'Terminé', 'Listo', 'Fertig', '完了', '完成'],
  ['Close (Esc)', 'Fermer (Échap)', 'Cerrar (Esc)', 'Schließen (Esc)', '閉じる (Esc)', '关闭 (Esc)'],
  ['Previous (←)', 'Précédent (←)', 'Anterior (←)', 'Zurück (←)', '前へ (←)', '上一步 (←)'],
  ['Previous step', 'Étape précédente', 'Paso anterior', 'Vorheriger Schritt', '前のステップ', '上一步'],
  ['Tour progress', 'Progression de la visite', 'Progreso del recorrido', 'Tour-Fortschritt', 'ツアーの進行状況', '导览进度'],
  ['The codebase', 'Le code', 'El código', 'Die Codebasis', 'コードベース', '代码库'],
  ['This codebase', 'Ce code', 'Este código', 'Diese Codebasis', 'このコードベース', '此代码库'],
  ['Where it starts', 'Là où ça commence', 'Dónde empieza', 'Wo es beginnt', '出発点', '从哪里开始'],
  ['What people use', 'Ce que les gens utilisent', 'Lo que usa la gente', 'Was Menschen nutzen', 'ユーザーが使う部分', '用户使用的部分'],
  ['Behind the scenes', 'En coulisses', 'Entre bastidores', 'Hinter den Kulissen', '裏側', '幕后'],
  ['Shared logic', 'Logique partagée', 'Lógica compartida', 'Gemeinsame Logik', '共通ロジック', '共享逻辑'],
  ['Core logic', 'Logique centrale', 'Lógica central', 'Kernlogik', '中核ロジック', '核心逻辑'],
  ['Where the data lives', 'Là où vivent les données', 'Dónde viven los datos', 'Wo die Daten liegen', 'データの置き場所', '数据所在'],
  ['Outside services', 'Services externes', 'Servicios externos', 'Externe Dienste', '外部サービス', '外部服务'],
  ['{n} outside services', '{n} services externes', '{n} servicios externos', '{n} externe Dienste', '外部サービス {n} 件', '{n} 个外部服务'],
  ['It relies on {list}.', 'S’appuie sur {list}.', 'Se apoya en {list}.', 'Stützt sich auf {list}.', '{list} に依存しています。', '它依赖 {list}。'],
  ['It also relies on {list}.', 'L’app s’appuie aussi sur {list}.', 'También se apoya en {list}.', 'Außerdem stützt es sich auf {list}.', '{list} にも依存しています。', '它还依赖 {list}。'],
  ['At the same stage: {list}.', 'Au même stade : {list}.', 'En la misma etapa: {list}.', 'Auf derselben Stufe: {list}.', '同じ段階: {list}。', '同一阶段：{list}。'],
  ['{list} and {n} more', '{list} et {n} autres', '{list} y {n} más', '{list} und {n} weitere', '{list} ほか {n} 件', '{list} 等另外 {n} 项'],
  // PR walkthrough and explainer
  ['PR walkthrough', 'Visite de la PR', 'Recorrido de la PR', 'PR-Überblick', 'PR ウォークスルー', 'PR 导览'],
  ['Added', 'Ajouté', 'Añadido', 'Neu', '追加', '新增'],
  ['Modified', 'Modifié', 'Modificado', 'Geändert', '変更', '修改'],
  ['Deleted', 'Supprimé', 'Eliminado', 'Gelöscht', '削除', '删除'],
  ['Unchanged', 'Inchangé', 'Sin cambios', 'Unverändert', '変更なし', '未变'],
  ['Parts', 'Parties', 'Partes', 'Bereiche', 'パート', '部分'],
  ['Connections', 'Connexions', 'Conexiones', 'Verbindungen', '接続', '连接'],
  ['Changed files', 'Fichiers modifiés', 'Archivos cambiados', 'Geänderte Dateien', '変更ファイル', '变更文件'],
  ['Affected screens', 'Écrans concernés', 'Pantallas afectadas', 'Betroffene Seiten', '影響のある画面', '受影响页面'],
  ['Affected endpoints', 'Endpoints concernés', 'Endpoints afectados', 'Betroffene Endpunkte', '影響のあるエンドポイント', '受影响端点'],
  ['+{n} more', '+{n} autres', '+{n} más', '+{n} weitere', 'ほか {n} 件', '另有 {n} 项'],
  ['{n} changed files', '{n} fichiers modifiés', '{n} archivos cambiados', '{n} geänderte Dateien', '変更ファイル {n} 件', '{n} 个变更文件'],
  ['Compared {base} with {head}.', 'Comparaison de {base} avec {head}.', 'Comparación de {base} con {head}.', 'Vergleich von {base} mit {head}.', '{base} と {head} を比較。', '对比 {base} 与 {head}。'],
  ['No changes between the two commits.', 'Aucun changement entre les deux commits.', 'No hay cambios entre los dos commits.', 'Keine Änderungen zwischen den beiden Commits.', '2つのコミット間に変更はありません。', '两次提交之间没有变化。'],
  ['Only documentation or lockfiles changed, so there is no diagram.', 'Seuls la documentation ou des fichiers de verrouillage ont changé : pas de diagramme.', 'Solo cambiaron la documentación o los lockfiles, así que no hay diagrama.', 'Es haben sich nur Doku oder Lockfiles geändert, daher gibt es kein Diagramm.', 'ドキュメントまたはロックファイルのみの変更のため、図はありません。', '仅文档或锁文件有变化，因此没有图表。'],
  ['No part of the map changed, so there is no diagram.', 'Aucune partie de la carte n’a changé : pas de diagramme.', 'Ninguna parte del mapa cambió, así que no hay diagrama.', 'Kein Bereich der Karte hat sich geändert, daher gibt es kein Diagramm.', 'マップ上のパートに変更がないため、図はありません。', '地图中没有部分发生变化，因此没有图表。'],
  ['To show the diagram, drag {light} (and {dark}) into the description.', 'Pour afficher le diagramme, glissez {light} (et {dark}) dans la description.', 'Para mostrar el diagrama, arrastra {light} (y {dark}) a la descripción.', 'Für das Diagramm {light} (und {dark}) in die Beschreibung ziehen.', '図を表示するには {light}（と {dark}）を説明欄にドラッグしてください。', '要显示图表，请将 {light}（和 {dark}）拖入描述中。'],
  ['In short', 'En bref', 'En resumen', 'Kurz gesagt', '要点', '概要'],
  ['How it works', 'Comment ça marche', 'Cómo funciona', 'So funktioniert es', '仕組み', '工作原理'],
  ['Source', 'Source', 'Fuente', 'Quelle', 'ソース', '源码'],
  ['Diagram of the parts involved', 'Diagramme des parties concernées', 'Diagrama de las partes implicadas', 'Diagramm der beteiligten Bereiche', '関係するパートの図', '相关部分示意图'],
  ['Visual style', 'Style visuel', 'Estilo visual', 'Darstellung', '表示スタイル', '视觉样式'],
  ['Saved', 'Enregistrées', 'Guardadas', 'Gespeichert', '保存済み', '已保存'],
  ['Save to the list', 'Ajouter à la liste', 'Guardar en la lista', 'In die Liste speichern', '一覧に保存', '保存到列表'],
  ['Remove from saved', 'Retirer des enregistrées', 'Quitar de guardadas', 'Aus Gespeichertem entfernen', '保存を解除', '取消保存'],
  ['Save answer', 'Enregistrer la réponse', 'Guardar respuesta', 'Antwort speichern', '回答を保存', '保存回答'],
  ['Delete saved answer', 'Supprimer la réponse enregistrée', 'Eliminar respuesta guardada', 'Gespeicherte Antwort löschen', '保存した回答を削除', '删除已保存的回答'],
  ['No saved answers yet.', 'Aucune réponse enregistrée.', 'Aún no hay respuestas guardadas.', 'Noch keine gespeicherten Antworten.', '保存した回答はまだありません。', '暂无已保存的回答。'],
  ['Show saved answers', 'Afficher les réponses enregistrées', 'Mostrar respuestas guardadas', 'Gespeicherte Antworten anzeigen', '保存した回答を表示', '显示已保存的回答'],
  ['Hide saved answers', 'Masquer les réponses enregistrées', 'Ocultar respuestas guardadas', 'Gespeicherte Antworten ausblenden', '保存した回答を隠す', '隐藏已保存的回答'],
  ['Minimize', 'Réduire', 'Minimizar', 'Minimieren', '最小化', '最小化'],
  ['Expand', 'Agrandir', 'Expandir', 'Aufklappen', '展開', '展开'],
  ['Close', 'Fermer', 'Cerrar', 'Schließen', '閉じる', '关闭'],
  ['Classic', 'Classique', 'Clásico', 'Klassisch', 'クラシック', '经典'],
  ['Blueprint', 'Plan', 'Plano', 'Blaupause', 'ブループリント', '蓝图'],
  ['Signal', 'Signal', 'Señal', 'Signal', 'シグナル', '信号'],
  ['Light or dark', 'Clair ou sombre', 'Claro u oscuro', 'Hell oder dunkel', 'ライト／ダーク', '浅色或深色'],
  ['Print or save as PDF', 'Imprimer ou enregistrer en PDF', 'Imprimir o guardar como PDF', 'Drucken oder als PDF speichern', '印刷または PDF 保存', '打印或存为 PDF'],
  // concept callouts
  ['Concepts here', 'Concepts ici', 'Conceptos aquí', 'Konzepte hier', 'ここで使われる概念', '此处的概念'],
  ['Middleware', 'Middleware', 'Middleware', 'Middleware', 'ミドルウェア', '中间件'],
  ['Code that runs on a request before (or after) the part that answers it. Good for logging, sign-in checks and headers, and the order it is added in matters.', 'Du code qui s’exécute sur une requête avant (ou après) la partie qui y répond. Utile pour les journaux, les contrôles de connexion et les en-têtes ; l’ordre d’ajout compte.', 'Código que se ejecuta en una petición antes (o después) de la parte que la responde. Sirve para registros, comprobar la sesión y cabeceras; el orden importa.', 'Code, der bei einer Anfrage vor (oder nach) dem antwortenden Teil läuft. Gut für Logs, Anmeldeprüfungen und Header; die Reihenfolge zählt.', 'リクエストに応答する処理の前後に動くコード。ログ、ログイン確認、ヘッダー設定などに使われ、追加する順序が重要です。', '在处理请求的代码之前（或之后）运行的代码。适合日志、登录检查和响应头，添加顺序很重要。'],
  ['Webhook', 'Webhook', 'Webhook', 'Webhook', 'Webhook', 'Webhook'],
  ['An address another service calls when something happens on its side. Check its signature before trusting it, and expect the same event more than once.', 'Une adresse qu’un autre service appelle quand il se passe quelque chose chez lui. Vérifiez sa signature avant de lui faire confiance, et attendez-vous à recevoir le même événement plusieurs fois.', 'Una dirección a la que otro servicio llama cuando ocurre algo en su lado. Verifica su firma antes de fiarte y espera recibir el mismo evento más de una vez.', 'Eine Adresse, die ein anderer Dienst aufruft, wenn bei ihm etwas passiert. Signatur prüfen, bevor man ihr traut, und damit rechnen, dass dasselbe Ereignis mehrfach kommt.', '他のサービスが何かあったときに呼び出すアドレス。信用する前に署名を検証し、同じイベントが複数回届く前提にします。', '其他服务在发生事件时调用的地址。信任前先校验签名，并预期同一事件可能送达多次。'],
  ['Scheduled job', 'Tâche planifiée', 'Tarea programada', 'Geplanter Job', '定期ジョブ', '定时任务'],
  ['Code that runs on a timer with nobody clicking anything. Make it safe to run twice, and decide what happens if the last run is still going.', 'Du code qui s’exécute à heure fixe, sans que personne ne clique. Il doit pouvoir tourner deux fois sans dégât ; décidez quoi faire si l’exécution précédente n’est pas finie.', 'Código que se ejecuta con un temporizador, sin que nadie haga clic. Debe poder ejecutarse dos veces sin daño, y hay que decidir qué pasa si la anterior sigue en marcha.', 'Code, der zeitgesteuert läuft, ohne dass jemand klickt. Er muss zweimal laufen dürfen, und es braucht eine Antwort, falls der letzte Lauf noch nicht fertig ist.', '誰も操作しなくてもタイマーで動くコード。2回動いても安全にし、前回の実行が終わっていない場合の扱いを決めておきます。', '无需点击、按时间自动运行的代码。要保证重复运行也安全，并想好上一次还没跑完时怎么办。'],
  ['Sign-in check', 'Contrôle de connexion', 'Comprobación de sesión', 'Anmeldeprüfung', 'ログイン確認', '登录检查'],
  ['A check of who is asking before the code goes on. Being signed in is not the same as being allowed to see this particular record.', 'Une vérification de qui fait la demande avant de continuer. Être connecté ne veut pas dire avoir le droit de voir cet enregistrement précis.', 'Una comprobación de quién pregunta antes de seguir. Tener sesión iniciada no es lo mismo que poder ver este registro en concreto.', 'Eine Prüfung, wer fragt, bevor der Code weitermacht. Angemeldet zu sein heißt nicht, genau diesen Datensatz sehen zu dürfen.', '処理を進める前に誰からの要求かを確認します。ログインしていることと、そのデータを見てよいことは別です。', '在继续执行前确认请求者是谁。已登录并不等于有权查看这条记录。'],
  ['Row-level security', 'Sécurité par ligne', 'Seguridad a nivel de fila', 'Zeilenbasierte Sicherheit', '行レベルセキュリティ', '行级安全'],
  ['Rules in the database itself about which rows each person can read or change, so they hold even if the app code forgets to check.', 'Des règles dans la base elle-même sur les lignes que chacun peut lire ou modifier : elles tiennent même si le code de l’app oublie de vérifier.', 'Reglas en la propia base de datos sobre qué filas puede leer o cambiar cada persona, de modo que valen aunque el código olvide comprobarlo.', 'Regeln in der Datenbank selbst, welche Zeilen wer lesen oder ändern darf. Sie gelten auch, wenn der App-Code die Prüfung vergisst.', '誰がどの行を読めるか・変更できるかをデータベース自体で定めるルール。アプリ側が確認を忘れても効きます。', '由数据库本身规定每个人能读或改哪些行，即使应用代码忘了检查也依然生效。'],
  ['Optimistic update', 'Mise à jour optimiste', 'Actualización optimista', 'Optimistisches Update', '楽観的更新', '乐观更新'],
  ['The screen shows the result before the server has confirmed it, so the app feels instant. It needs a way back if the request fails.', 'L’écran affiche le résultat avant confirmation du serveur, pour que l’app paraisse instantanée. Il faut pouvoir revenir en arrière si la requête échoue.', 'La pantalla muestra el resultado antes de que el servidor lo confirme, para que la app parezca instantánea. Hace falta poder deshacer si la petición falla.', 'Die Oberfläche zeigt das Ergebnis, bevor der Server es bestätigt hat, damit die App sofort wirkt. Schlägt die Anfrage fehl, braucht es einen Weg zurück.', 'サーバーの確認前に結果を表示して、即座に動くように見せます。失敗時に元へ戻す手段が必要です。', '在服务器确认之前先显示结果，让应用感觉即时响应。请求失败时需要能回退。'],
  ['Caching', 'Mise en cache', 'Caché', 'Caching', 'キャッシュ', '缓存'],
  ['Keeping an answer around so it does not have to be worked out again. The hard part is knowing when it has gone stale.', 'Garder une réponse sous la main pour ne pas la recalculer. Le difficile est de savoir quand elle est périmée.', 'Guardar una respuesta para no tener que calcularla otra vez. Lo difícil es saber cuándo se ha quedado vieja.', 'Eine Antwort aufheben, damit sie nicht neu berechnet werden muss. Schwierig ist zu wissen, wann sie veraltet ist.', '再計算しないよう結果を保持しておくこと。難しいのは、いつ古くなったかを判断することです。', '把结果留存起来，避免重新计算。难点在于判断它何时过期。'],
  ['Retries', 'Nouvelles tentatives', 'Reintentos', 'Wiederholungen', 'リトライ', '重试'],
  ['Trying again when something fails for a moment. It needs a limit and a growing wait, and the action must be safe to repeat.', 'Réessayer quand quelque chose échoue un instant. Il faut une limite, une attente croissante, et une action qu’on peut répéter sans risque.', 'Volver a intentar cuando algo falla un momento. Necesita un límite, una espera creciente y que la acción se pueda repetir sin daño.', 'Erneut versuchen, wenn etwas kurz fehlschlägt. Es braucht ein Limit, wachsende Wartezeiten und eine Aktion, die man gefahrlos wiederholen kann.', '一時的な失敗時にやり直すこと。回数の上限と徐々に長くなる待ち時間、そして繰り返しても安全な処理が必要です。', '短暂失败时再试一次。需要次数上限和逐渐变长的等待，并且操作必须可以安全重复。'],
];

export const LABELS = Object.fromEntries(COLUMNS.map((lang, i) => [lang, Object.fromEntries(TABLE.map((row) => [row[0], row[i + 1]]))]));
export const KEYS = TABLE.map((row) => row[0]);

const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);

/** `t(english, vars)`: the label in that language, or the English itself. */
export function translator(lang) {
  const dict = own(LABELS, lang) ? LABELS[lang] : null;
  return (english, vars = {}) => (own(dict, english) && dict[english] ? dict[english] : english)
    .replace(/\{(\w+)\}/g, (m, k) => (own(vars, k) ? String(vars[k]) : m));
}

/** "fr", "FR", "fr-CA" and "fr_FR" are all French. null when it isn't one of ours. */
export function normalizeLanguage(value) {
  if (typeof value !== 'string') return null;
  const code = value.trim().toLowerCase().split(/[-_]/)[0];
  return own(LANGUAGES, code) ? code : null;
}

/**
 * The flag wins, then config.json, then English. Writes nothing: `save()` persists a flag, once the caller
 * knows the build is going ahead.
 */
export function resolveLanguage(flag, mapFolder) {
  const file = path.join(mapFolder, 'config.json');
  let config = {};
  try {
    const read = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (read && typeof read === 'object' && !Array.isArray(read)) config = read;
  } catch {}
  if (flag !== undefined) {
    const lang = normalizeLanguage(flag);
    if (!lang) return { lang: 'en', error: `--language ${typeof flag === 'string' ? JSON.stringify(flag) : ''} is not a language this map speaks; use one of ${Object.keys(LANGUAGES).join(', ')}`, save: () => null };
    return { lang, save: () => {
      if (config.language === lang) return null;
      fs.mkdirSync(mapFolder, { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ ...config, language: lang }, null, 2) + '\n');
      return file;
    } };
  }
  return { lang: normalizeLanguage(config.language) || 'en', save: () => null };
}

/** What an agent writing text for the map is told. Empty for English. */
export function writingInstruction(lang) {
  if (lang === 'en' || !own(LANGUAGES, lang)) return '';
  return `Write every name, label, summary, description, tour stop, flow and domain you produce in ${LANGUAGES[lang]}. Keep file paths, code identifiers, ids and URLs exactly as they are. Leave names and text that are already written, by a person or an earlier run, as they are: never translate or replace them unless asked.`;
}
