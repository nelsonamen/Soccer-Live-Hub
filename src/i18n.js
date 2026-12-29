// English and European Portuguese. Home Assistant supplies the default locale.
const TRANSLATIONS = {
  en: {
    'editor.tab_logos': 'Show logos on navigation tabs',
    'editor.title_example': 'e.g. Football',
    'hub.sports': 'Sports',
    'hub.football': 'Football',
    'hub.general': 'General',
    'ui.sync_auth_failed': 'Cannot retrieve data',
    'ui.sync_auth_failed_hint': 'Cannot retrieve data',
    // Soccer Live Hub Editor
    'editor.whole_card': 'Card Settings',
    'editor.whole_card_desc': 'These settings apply to every module in this card.',
    'editor.card_subtitle': 'Card subtitle',
    'editor.card_subtitle_placeholder': 'e.g. Your football view',
    'editor.layout_mode': 'Layout mode',
    'editor.layout_tabs': 'Tabs (Navigation Bar)',
    'editor.layout_stack': 'Stack (Vertical List)',
    'editor.selected_content': 'Modules',
    'editor.selected_content_desc': 'Choose a module to edit only its content, behavior and appearance.',
    'editor.add_module': 'Add module',
    'editor.choose_content': 'Choose content…',
    'editor.editing_module': 'Editing Module {current} of {total}',
    'editor.editing_module_desc': 'Only this module is affected by the settings below.',
    'editor.module_title': 'Module title',
    'editor.module_team': 'Module team',
    'editor.inherit_card_team': 'Inherit card team ({team})',
    'editor.module_category': 'Category / Competition (optional)',
    'editor.module_category_hint': 'e.g. Premier League, UEFA Champions League, Cup...',
    'editor.broadcast_sensor': 'Broadcast / Channel sensor',
    'editor.module_options': 'Module Options',
    'editor.no_additional_options': 'This module type has no additional options.',
    'editor.error_loading_editor': 'Error loading editor',
    'editor.duplicate_module': 'Duplicate module',
    'editor.remove_module': 'Remove module',
    'ui.invalid_module': 'Removed or invalid module',
    'ui.unknown_module': 'Unknown module',
    // Card titles
    'popup.details_unavailable': 'Detailed statistics unavailable for this match',
    'hub.all_matches': 'All matches',
    'card.team': 'Matches',
    'hub.description': 'Football matches, live scores and standings',
    'hub.groups': 'Groups',
    'hub.next': 'Next match',
    'hub.form': 'Recent form',
    'hub.no_next': 'No further fixtures scheduled.',
    'hub.auto': 'Automatic',
    'hub.calendar': 'Calendar',
    'hub.highlight': 'Highlight my team',
    'hub.all_competitions': 'All competitions',
    'card.bracket': 'Bracket',
    'card.standings': 'Standings',
    'card.stats': 'Stats',
    'card.commentary': 'Commentary',
    'card.video': 'Video',
    'ui.neutral_site': 'Neutral venue',
    'ui.open_stats': 'Open ESPN stats',
    'ui.open_commentary': 'Open ESPN commentary',
    'ui.open_video': 'Open ESPN video',

    // Bracket rounds
    'round.final': 'Final',
    'round.semifinals': 'Semifinals',
    'round.quarterfinals': 'Quarterfinals',
    'round.r16': 'Round of 16',
    'round.r32': 'Round of 32',
    'round.r64': 'Round of 64',
    'round.r128': 'Round of 128',
    'round.third_place': 'Third Place',
    'round.knockout_playoffs': 'Knockout Playoffs',
    'round.promotion_relegation_playoffs': 'Promotion/Relegation Playoffs',
    'round.promotion_playoffs': 'Promotion Playoffs',
    'round.relegation_playoffs': 'Relegation Playoffs',
    'round.play_outs': 'Play-outs',
    'group.label': 'Group {id}',
    'round.preliminary': 'Preliminary Round',
    'round.league_phase': 'League Phase',
    'round.group_stage': 'Group Stage',
    'round.cup_round': 'Round {n}',

    // Bracket UI
    'bracket.tbd': 'TBD',
    'bracket.pending_team': 'To be decided',
    'bracket.winner_of': 'Winner of',
    'bracket.tied_agg': 'Tied agg.',
    'bracket.agg': 'Agg.',
    'bracket.first_leg': 'First leg',
    'bracket.second_leg': 'Second leg',
    'bracket.tab_bracket': 'Knockouts',
    'bracket.won': 'Won',
    'bracket.eliminated': 'Eliminated',
    'bracket.division': 'League {div}',
    'bracket.result_pending': 'Pending',

    // Match status
    'status.live': 'Live',
    'status.finished': 'Finished',
    'status.full_time': 'Full Time',
    'status.tr': 'FT',
    'status.extra_time_short': 'ET',
    'status.aet': 'AET',
    'status.pen': 'PEN',
    'status.pen_short': 'pen.',
    'status.pst': 'Postponed',
    'status.susp': 'Suspended',
    'status.canc': 'Cancelled',
    'status.halftime': 'Halftime',
    'status.first_half': '1st Half',
    'status.second_half': '2nd Half',
    'status.kickoff': 'Kickoff',
    'status.end': 'End',
    'status.extra_time': 'Extra Time',
    'status.extra_time_start': 'Start Extra Time',
    'status.extra_time_halftime': 'Halftime Extra Time',
    'status.extra_time_second_half': '2nd Half Extra Time',
    'status.extra_time_end': 'End Extra Time',
    'status.shootout': 'Penalty Shootout',
    'status.shootout_start': 'Start Shootout',
    'status.end_match': 'End of Match',

    // Match events
    'event.goal': 'Goal',
    'event.goal_cancelled': 'Goal cancelled',
    'event.fixture_changed': 'Fixture changed',
    'event.yellow_card': 'Yellow Card',
    'event.red_card': 'Red Card',
    'event.substitution': 'Substitution',

    'event.header': 'Header',
    'event.shot': 'Shot',
    'event.penalty': 'Penalty',
    'event.own_goal': 'Own goal',
    'event.free_kick': 'Free kick',

    // Form pills
    'form.W': 'W',
    'form.D': 'D',
    'form.L': 'L',

    // Team card
    'team.details': 'Details',
    'team.possession': 'Possession',
    'team.shots': 'Shots',
    'team.on_target': 'On target',
    'team.xg': 'xG',
    'team.fouls': 'Fouls',
    'stat.assists': 'Assists',
    'stat.goals': 'Goals',
    'stat.goal_difference': 'Goal difference',
    'stat.goals_conceded': 'Goals conceded',
    'stat.shot_pct': 'Shot accuracy',
    'stat.pass_pct': 'Pass accuracy',
    'stat.cross_pct': 'Cross accuracy',
    'stat.longball_pct': 'Long ball accuracy',
    'stat.tackle_pct': 'Tackles won (%)',
    'stat.crosses': 'Crosses',
    'stat.long_balls': 'Long balls',
    'stat.effective_tackles': 'Tackles won',
    'stat.effective_clearance': 'Effective clearances',
    'stat.defensive_interventions': 'Defensive interventions',
    'stat.penalty_shots': 'Penalties taken',
    'popup.referee': 'Referee · {name}',
    'popup.attendance': 'Attendance · {count}',
    'popup.season_stats': 'Season statistics',
    'profile.position': 'Position',
    'profile.points': 'Points',
    'profile.played': 'Played',
    'profile.wins': 'Wins',
    'profile.draws': 'Draws',
    'profile.losses': 'Losses',
    'profile.scored': 'Goals for',
    'profile.conceded': 'Goals against',
    'profile.difference': 'Goal difference',
    'profile.stale': 'Showing the last available data.',
    'popup.recent': 'Recent results',
    'popup.leaders': 'Player leaders',
    'popup.load_error': 'Could not load match details. Reopen to try again.',
    'stat.corners': 'Corners',
    'stat.appearances': 'Appearances',
    'stat.shot_assists': 'Shot assists',
    'stat.yellow_cards': 'Yellow cards',
    'stat.shots_off_target': 'Shots off target',
    'stat.expected_goals': 'Expected goals',
    'stat.expected_goals_open_play': 'xG open play',
    'stat.expected_goals_set_play': 'xG set play',
    'stat.expected_goals_non_penalty': 'xG (non-penalty)',
    'stat.expected_goals_on_target': 'xG on target',
    'stat.touches_opposition_box': 'Touches in opposition box',
    'stat.big_chances': 'Big chances',
    'stat.big_chances_missed': 'Big chances missed',
    'stat.accurate_passes': 'Accurate passes',
    'stat.red_cards': 'Red cards',
    'stat.offsides': 'Offsides',
    'stat.saves': 'Saves',
    'stat.blocked_shots': 'Blocked shots',
    'stat.total_passes': 'Total passes',
    'stat.passes_completed': 'Passes completed',
    'stat.tackles': 'Tackles',
    'stat.interceptions': 'Interceptions',
    'stat.aerial_duels_won': 'Aerial duels won',
    'stat.free_kick_goals': 'Free kick goals',
    'stat.penalty_goals': 'Penalty goals',
    'stat.accurate_crosses': 'Accurate crosses',
    'stat.clearances': 'Clearances',
    'stat.successful_dribbles': 'Successful dribbles',
    'stat.duels_won': 'Duels won',
    'stat.ground_duels_won': 'Ground duels won',
    'stat.accurate_long_balls': 'Accurate long balls',
    'stat.opposition_half_passes': 'Passes in opposition half',
    'stat.own_half_passes': 'Passes in own half',
    'stat.throws': 'Throw-ins',
    'stat.blocks': 'Blocks',
    'stat.shots_inside_box': 'Shots inside box',
    'stat.shots_outside_box': 'Shots outside box',
    'stat.hit_woodwork': 'Hit woodwork',
    'team.spectators': 'spectators',
    'match.formation': 'Formation',
    'team.top_scorer': 'Top scorer',
    'team.upcoming_matches': 'Upcoming matches',
    'team.previous_matches': 'Previous matches',
    'team.h2h': 'Head to head',
    'team.pts': 'pts',
    'team.off_season': 'New season starts soon',

    // Time relative
    'time.today': 'Today',
    'time.tomorrow': 'Tomorrow',

    // Standings zones
    'zone.champions': 'Champions',
    'zone.europa': 'Europa',
    'zone.relegation': 'Relegation',
    'zone.conference': 'Conference League',
    'zone.qualified': 'Qualified',
    'zone.third_place_playoff': 'Best 3rd',
    'zone.eliminated': 'Eliminated',
    'hero.not_started': 'Not started',


    // Standings table
    'col.pos': '#',
    'col.team': 'Team',
    'col.played': 'P',
    'col.wins': 'W',
    'col.draws': 'D',
    'col.losses': 'L',
    'col.gd': '+/-',
    'col.points': 'Pts',

    // Generic
    'generic.no_match': 'No match available',
    'generic.unknown_entity': 'Unknown entity',
    'generic.close': 'Close',

    'generic.unknown': 'Unknown',
    'generic.home': 'Home',
    'generic.away': 'Away',

    // Match details popup
    'popup.match_details': 'Match details',
    'popup.lineups': 'Lineups',
    'popup.timeline': 'Timeline',
    'popup.h2h': 'Head-to-head',
    'popup.ratings': 'Player ratings',
    'popup.player_of_match': 'Player of the match',
    'popup.substitutes': 'Substitutes',

    // Months (short)
    'month.1': 'Jan', 'month.2': 'Feb', 'month.3': 'Mar', 'month.4': 'Apr',
    'month.5': 'May', 'month.6': 'Jun', 'month.7': 'Jul', 'month.8': 'Aug',
    'month.9': 'Sep', 'month.10': 'Oct', 'month.11': 'Nov', 'month.12': 'Dec',

    // Generic UI strings
    'ui.loading': 'Loading...',
    'ui.open_editor_to_configure': 'Soccer Live Hub — open the editor to configure this card.',
    'ui.competitions_hidden': 'The competitions on this card are turned off. Enable them in the Soccer Live Hub integration settings.',
    'editor.competition_disabled': 'Disabled in the integration',
    'ui.sensor_unavailable': 'Sensor unavailable',
    'ui.loading_timeout': 'Loading timeout',
    'ui.entity_not_responding': 'Entity not responding',
    'ui.check_integration': 'Check if the integration is running',
    'ui.off_season': 'Off season',
    'ui.wrong_entity_type': 'Wrong sensor type',
    'ui.wrong_entity_type_hint': 'This card expects a different sensor',
    'ui.entity_not_found': 'Entity not found',
    'ui.check_entity_config': 'Check the entity configuration',
    'ui.sensor_unavailable_hint': 'Check if the Soccer Live integration is running',
    'ui.restart_ha': 'Restart Home Assistant or check the integration',
    'ui.no_standings_data': 'No standings data',
    'ui.sync_fetching': 'Fetching matches…',
    'ui.sync_fetching_hint': 'The integration is loading data for the first time',
    'ui.sync_rate_limited': 'Temporarily rate limited',
    'ui.sync_rate_limited_hint': 'The data provider is limiting requests; this resumes automatically',


    'ui.sync_provider_unavailable': 'Data provider unavailable',
    'ui.sync_provider_unavailable_hint': 'Could not reach the data provider; retrying automatically',

    'standings.preseason': 'Season {season} has not started yet',

    // Match display
    'match.vs': 'VS',
    'match.draw': 'D',
    'tab.stats': 'Stats',
    'tab.lineup': 'Lineup',

    // Editor labels
    'editor.sensor': 'Sensor',
    'editor.settings': 'Settings',
    'editor.section_display': 'Display',
    'editor.entity': 'Entity',
    'editor.select': 'Select…',
    'editor.hide_broadcasts': 'Hide broadcasts',
    'editor.inherit': 'Shared',
    'skin.appearance': 'Appearance',
    'skin.appearance_dark': 'Dark',
    'skin.appearance_light': 'Light',
    'skin.appearance_ha': 'Home Assistant theme',
    'match.review': 'Match review',
    'story.final_result': '{home} – {away} finished {score}.',
    'story.current_score': '{home} – {away} is currently {score}.',
    'story.comeback': '{team} came from behind.',
    'story.xg_dominance': '{team} created the most danger ({value} xG).',
    'story.shot_dominance': '{team} dominated the attempts ({value} shots).',
    'match.expected': 'Expected',
    'editor.show_goals_per_team': 'Show goals per team',
    'editor.card_title': 'Card title',
    'editor.matches_entity': 'Schedule entity (matches)',
    'editor.standings_entity': 'Standings entity',
    'editor.standings_group': 'Group',
    'editor.all_groups': 'All',
    'editor.show': 'Show',
  },
  pt: {
    'editor.tab_logos': 'Mostrar logótipos nos separadores de navegação',
    'editor.title_example': 'Ex. Futebol',
    'hub.sports': 'Desporto',
    'hub.football': 'Futebol',
    'hub.general': 'Geral',
    'ui.sync_auth_failed': 'Não foi possível obter dados',
    'ui.sync_auth_failed_hint': 'Não foi possível obter dados',
    // Soccer Live Hub Editor
    'editor.whole_card': 'Configurações do Cartão',
    'editor.whole_card_desc': 'Estas configurações aplicam-se a todos os módulos deste cartão.',
    'editor.card_subtitle': 'Subtítulo do cartão',
    'editor.card_subtitle_placeholder': 'ex. A tua vista de futebol',
    'editor.layout_mode': 'Modo de layout',
    'editor.layout_tabs': 'Abas (Barra de Navegação)',
    'editor.layout_stack': 'Empilhado (Lista Vertical)',
    'editor.selected_content': 'Módulos',
    'editor.selected_content_desc': 'Escolha um módulo para editar apenas o seu conteúdo, comportamento e aparência.',
    'editor.add_module': 'Adicionar módulo',
    'editor.choose_content': 'Escolher conteúdo…',
    'editor.editing_module': 'A editar o módulo {current} de {total}',
    'editor.editing_module_desc': 'Apenas este módulo é afetado pelas configurações abaixo.',
    'editor.module_title': 'Título do módulo',
    'editor.module_team': 'Equipa do módulo',
    'editor.inherit_card_team': 'Herdar equipa do cartão ({team})',
    'editor.module_category': 'Categoria / Competição (opcional)',
    'editor.module_category_hint': 'ex. Primeira Liga, UEFA Champions League, Taça...',
    'editor.broadcast_sensor': 'Sensor de Canal / Transmissão',
    'editor.module_options': 'Opções do Módulo',
    'editor.no_additional_options': 'Este tipo de módulo não tem opções adicionais.',
    'editor.error_loading_editor': 'Erro ao carregar editor',
    'editor.duplicate_module': 'Duplicar módulo',
    'editor.remove_module': 'Remover módulo',
    'ui.invalid_module': 'Módulo removido ou inválido',
    'ui.unknown_module': 'Módulo desconhecido',
    'popup.details_unavailable': 'Estatísticas detalhadas indisponíveis para este jogo',
    'hub.all_matches': 'Todos os jogos',
    'card.team': 'Jogos',
    'hub.description': 'Jogos, resultados em direto e classificação',
    'hub.groups': 'Grupos',
    'hub.next': 'Próximo jogo',
    'hub.form': 'Forma recente',
    'hub.no_next': 'Sem jogos agendados.',
    'hub.auto': 'Automático',
    'hub.calendar': 'Calendário',
    'hub.highlight': 'Destacar a minha equipa',
    'hub.all_competitions': 'Todas as competições',
    'editor.inherit': 'Partilhado',
    'editor.section_display': 'Apresentação',
    'editor.show': 'Mostrar',
    'match.expected': 'Esperado',
    'popup.player_of_match': 'Homem do jogo',
    'popup.ratings': 'Notas dos jogadores',
    'popup.substitutes': 'Suplentes',
    'skin.appearance': 'Aparência',
    'skin.appearance_dark': 'Escuro',
    'skin.appearance_ha': 'Tema Home Assistant',
    'skin.appearance_light': 'Claro',
    'stat.accurate_passes': 'Passes certos',
    'stat.big_chances': 'Grandes oportunidades',
    'stat.big_chances_missed': 'Grandes oportunidades falhadas',
    'stat.expected_goals': 'Golos esperados',
    'stat.expected_goals_non_penalty': 'xG (sem penáltis)',
    'stat.expected_goals_on_target': 'xG à baliza',
    'stat.expected_goals_open_play': 'xG em jogo corrido',
    'stat.expected_goals_set_play': 'xG em bolas paradas',
    'stat.shots_off_target': 'Remates fora',
    'stat.touches_opposition_box': 'Toques na área adversária',


    'ui.sync_fetching': 'A carregar jogos…',
    'ui.sync_fetching_hint': 'A integração está a carregar os dados pela primeira vez',
    'ui.sync_provider_unavailable': 'Fornecedor de dados indisponível',
    'ui.sync_provider_unavailable_hint': 'Não foi possível contactar o fornecedor; a tentar novamente',
    'ui.sync_rate_limited': 'Temporariamente limitado',
    'ui.sync_rate_limited_hint': 'O fornecedor está a limitar os pedidos; retoma automaticamente',
    'card.bracket': 'Eliminatórias',
    'card.standings': 'Classificação',
    'card.stats': 'Estatísticas',
    'card.commentary': 'Comentário',
    'card.video': 'Vídeo',
    'ui.neutral_site': 'Campo neutro',
    'ui.open_stats': 'Abrir estatísticas ESPN',
    'ui.open_commentary': 'Abrir comentário ESPN',
    'ui.open_video': 'Abrir vídeo ESPN',

    'round.final': 'Final',
    'round.semifinals': 'Meias-finais',
    'round.quarterfinals': 'Quartos de final',
    'round.r16': 'Oitavos de final',
    'round.r32': '16 avos-de-final',
    'round.r64': '32 avos-de-final',
    'round.r128': '64 avos-de-final',
    'round.third_place': 'Terceiro lugar',
    'round.knockout_playoffs': 'Play-offs',
    'round.promotion_relegation_playoffs': 'Play-offs de subida/descida',
    'round.promotion_playoffs': 'Play-offs de subida',
    'round.relegation_playoffs': 'Play-offs de descida',
    'round.play_outs': 'Play-outs',
    'group.label': 'Grupo {id}',
    'round.preliminary': 'Fase preliminar',
    'round.league_phase': 'Fase de Liga',
    'round.group_stage': 'Fase de Grupos',
    'round.cup_round': '{n}ª Eliminatória',

    'bracket.tbd': 'A def.',
    'bracket.pending_team': 'Por definir',
    'bracket.winner_of': 'Vencedor de',
    'bracket.tied_agg': 'Empate no conjunto das duas mãos',
    'bracket.agg': 'Combinado:',
    'bracket.first_leg': '1.ª mão',
    'bracket.second_leg': '2.ª mão',
    'bracket.tab_bracket': 'Eliminatórias',
    'bracket.won': 'Ganhou',
    'bracket.eliminated': 'Eliminado',
    'bracket.division': 'Liga {div}',
    'bracket.result_pending': 'Por confirmar',

    'status.live': 'Em direto',
    'status.finished': 'Terminado',
    'status.full_time': 'Tempo normal',
    'status.tr': 'TR',
    'status.extra_time_short': 'Prol.',
    'status.aet': 'AP',
    'status.pen': 'PEN',
    'status.pen_short': 'pen.',
    'status.pst': 'Adiado',
    'status.susp': 'Suspenso',
    'status.canc': 'Cancelado',
    'status.halftime': 'Intervalo',
    'status.first_half': '1.ª parte',
    'status.second_half': '2.ª parte',
    'status.kickoff': 'Pontapé de saída',
    'status.end': 'Fim',
    'status.extra_time': 'Prolongamento',
    'status.extra_time_start': 'Início do prolongamento',
    'status.extra_time_halftime': 'Intervalo do prolongamento',
    'status.extra_time_second_half': '2.ª parte do prolongamento',
    'status.extra_time_end': 'Fim do prolongamento',
    'status.shootout': 'Penáltis',
    'status.shootout_start': 'Início dos penáltis',
    'status.end_match': 'Fim do jogo',

    'event.goal': 'Golo',
    'event.goal_cancelled': 'Golo anulado',
    'event.fixture_changed': 'Jogo alterado',
    'event.yellow_card': 'Cartão amarelo',
    'event.red_card': 'Cartão vermelho',
    'event.substitution': 'Substituição',

    'event.header': 'Cabeceamento',
    'event.shot': 'Remate',
    'event.penalty': 'Penálti',
    'event.own_goal': 'Autogolo',
    'event.free_kick': 'Livre',

    'form.W': 'V',
    'form.D': 'E',
    'form.L': 'D',

    'team.details': 'Detalhes',
    'team.possession': 'Posse',
    'team.shots': 'Remates',
    'team.on_target': 'Remates à baliza',
    'team.xg': 'xG',
    'team.fouls': 'Faltas',
    'stat.assists': 'Assistências',
    'stat.goals': 'Golos',
    'stat.goal_difference': 'Diferença de golos',
    'stat.goals_conceded': 'Golos sofridos',
    'stat.shot_pct': 'Precisão dos remates',
    'stat.pass_pct': 'Precisão dos passes',
    'stat.cross_pct': 'Precisão dos cruzamentos',
    'stat.longball_pct': 'Precisão das bolas longas',
    'stat.tackle_pct': 'Desarmes bem-sucedidos (%)',
    'stat.crosses': 'Cruzamentos',
    'stat.long_balls': 'Bolas longas',
    'stat.effective_tackles': 'Desarmes bem-sucedidos',
    'stat.effective_clearance': 'Cortes eficazes',
    'stat.defensive_interventions': 'Intervenções defensivas',
    'stat.penalty_shots': 'Penáltis cobrados',
    'popup.referee': 'Árbitro · {name}',
    'popup.attendance': 'Espectadores · {count}',
    'popup.season_stats': 'Estatísticas da época',
    'profile.position': 'Posição',
    'profile.points': 'Pontos',
    'profile.played': 'Jogos',
    'profile.wins': 'Vitórias',
    'profile.draws': 'Empates',
    'profile.losses': 'Derrotas',
    'profile.scored': 'Golos marcados',
    'profile.conceded': 'Golos sofridos',
    'profile.difference': 'Diferença de golos',
    'profile.stale': 'A mostrar os últimos dados disponíveis.',
    'popup.recent': 'Últimos resultados',
    'popup.leaders': 'Jogadores em destaque',
    'popup.load_error': 'Não foi possível carregar a ficha. Volta a abri-la para tentar novamente.',
    'stat.corners': 'Cantos',
    'stat.appearances': 'Presenças',
    'stat.shot_assists': 'Passes para remate',
    'stat.yellow_cards': 'Cartões amarelos',
    'stat.red_cards': 'Cartões vermelhos',
    'stat.offsides': 'Foras de jogo',
    'stat.saves': 'Defesas',
    'stat.blocked_shots': 'Remates bloqueados',
    'stat.total_passes': 'Total de passes',
    'stat.passes_completed': 'Passes concluídos',
    'stat.tackles': 'Desarmes',
    'stat.interceptions': 'Interceções',
    'stat.aerial_duels_won': 'Duelos aéreos ganhos',
    'stat.free_kick_goals': 'Golos de livre',
    'stat.penalty_goals': 'Golos de penálti',
    'stat.accurate_crosses': 'Cruzamentos certos',
    'stat.clearances': 'Cortes',
    'stat.successful_dribbles': 'Dribles bem-sucedidos',
    'stat.duels_won': 'Duelos ganhos',
    'stat.ground_duels_won': 'Duelos no chão ganhos',
    'stat.accurate_long_balls': 'Bolas longas certas',
    'stat.opposition_half_passes': 'Passes no meio-campo adversário',
    'stat.own_half_passes': 'Passes no próprio meio-campo',
    'stat.throws': 'Lançamentos laterais',
    'stat.blocks': 'Bloqueios',
    'stat.shots_inside_box': 'Remates dentro da área',
    'stat.shots_outside_box': 'Remates fora da área',
    'stat.hit_woodwork': 'Bolas nos postes',
    'team.spectators': 'espectadores',
    'match.formation': 'Formação',
    'team.top_scorer': 'Melhor marcador',
    'team.upcoming_matches': 'Próximos jogos',
    'team.previous_matches': 'Jogos anteriores',
    'team.h2h': 'Confronto direto',
    'team.pts': 'pts',
    'team.off_season': 'Nova época em breve',

    'time.today': 'Hoje',
    'time.tomorrow': 'Amanhã',

    'zone.champions': 'Champions League',
    'zone.europa': 'Europa League',
    'zone.conference': 'Conference League',
    'zone.relegation': 'Despromoção',
    'zone.qualified': 'Classificado',
    'zone.third_place_playoff': 'Melhores 3°',
    'zone.eliminated': 'Eliminado',
    'hero.not_started': 'Não iniciado',


    'col.pos': '#',
    'col.team': 'Equipa',
    'col.played': 'J',
    'col.wins': 'V',
    'col.draws': 'E',
    'col.losses': 'D',
    'col.gd': '+/-',
    'col.points': 'Pts',

    'generic.no_match': 'Nenhum jogo disponível',
    'generic.unknown_entity': 'Entidade desconhecida',
    'generic.close': 'Fechar',

    'generic.unknown': 'Desconhecido',
    'generic.home': 'Casa',
    'generic.away': 'Fora',

    'popup.match_details': 'Detalhes do jogo',
    'popup.lineups': 'Onzes iniciais',
    'popup.timeline': 'Cronologia',
    'popup.h2h': 'Confronto direto',

    'month.1': 'Jan', 'month.2': 'Fev', 'month.3': 'Mar', 'month.4': 'Abr',
    'month.5': 'Mai', 'month.6': 'Jun', 'month.7': 'Jul', 'month.8': 'Ago',
    'month.9': 'Set', 'month.10': 'Out', 'month.11': 'Nov', 'month.12': 'Dez',

    'ui.loading': 'A carregar...',
    'ui.open_editor_to_configure': 'Soccer Live Hub — abra o editor para configurar este cartão.',
    'ui.competitions_hidden': 'As competições deste cartão estão desativadas. Ative-as nas definições da integração Soccer Live Hub.',
    'editor.competition_disabled': 'Desativada na integração',
    'ui.sensor_unavailable': 'Sensor indisponível',
    'ui.loading_timeout': 'Tempo de carregamento esgotado',
    'ui.entity_not_responding': 'Entidade não responde',
    'ui.check_integration': 'Verifique se a integração está ativa',
    'ui.off_season': 'Fora de temporada',
    'ui.wrong_entity_type': 'Tipo de sensor incorreto',
    'ui.wrong_entity_type_hint': 'Este cartão espera um sensor diferente',
    'ui.entity_not_found': 'Entidade não encontrada',
    'ui.check_entity_config': 'Verifique a configuração da entidade',
    'ui.sensor_unavailable_hint': 'Verifique se a integração Soccer Live está ativa',
    'ui.restart_ha': 'Reinicie o Home Assistant ou verifique a integração',
    'ui.no_standings_data': 'Sem dados de classificação',

    'standings.preseason': 'A temporada {season} ainda não começou',

    'match.vs': 'VS',
    'match.draw': 'E',
    'tab.stats': 'Estatísticas',
    'tab.lineup': 'Onze inicial',

    // Editor labels
    'editor.sensor': 'Sensor',
    'editor.settings': 'Definições',
    'story.final_result': '{home} – {away} terminou {score}.',
    'story.current_score': '{home} – {away} está atualmente {score}.',
    'story.comeback': '{team} recuperou de uma desvantagem.',
    'story.xg_dominance': '{team} criou mais perigo ({value} xG).',
    'story.shot_dominance': '{team} dominou as tentativas ({value} remates).',
    'match.review': 'Análise do jogo',
    'editor.entity': 'Entidade',
    'editor.select': 'Selecionar…',
    'editor.hide_broadcasts': 'Ocultar canais de TV',
    'editor.standings_group': 'Grupo',
    'editor.all_groups': 'Todos',
    'editor.show_goals_per_team': 'Mostrar golos por equipa',
    'editor.card_title': 'Título do cartão',
    'editor.matches_entity': 'Entidade de jogos (calendário)',
    'editor.standings_entity': 'Entidade da classificação',
  },
};

const SUPPORTED_LANGS = ['en', 'pt'];

/**
 * Resolve the language to use for the card.
 * Priority: config.language → hass.locale.language → hass.language → 'en'.
 * Only supported languages are accepted.
 */
export function resolveLang(hass, config) {
  const candidates = [];
  if (config && typeof config.language === 'string') candidates.push(config.language);
  // Shared per-sensor default (card_defaults.language) wins over the HA locale
  // but not over an explicit card language.
  const entityId = config && (config.entity || (config.entities && config.entities[0]));
  const shared = entityId && hass && hass.states && hass.states[entityId] &&
    hass.states[entityId].attributes && hass.states[entityId].attributes.card_defaults;
  if (shared && typeof shared.language === 'string') candidates.push(shared.language);
  if (hass && hass.locale && hass.locale.language) candidates.push(hass.locale.language);
  if (hass && hass.language) candidates.push(hass.language);
  for (const c of candidates) {
    if (!c) continue;
    const locale = String(c).toLowerCase().replace('_', '-');
    const code = locale === 'pt-pt' ? 'pt' : locale.startsWith('en-') ? 'en' : locale;
    if (SUPPORTED_LANGS.includes(code)) return code;
  }
  return 'en';
}

/**
 * Return the translation for the given key in the chosen language, with fallback
 * to English and then to the key itself. Supports {n}, {team}, etc. interpolation.
 */
export function t(key, lang, vars) {
  const dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
  let str = dict[key];
  if (str === undefined) str = TRANSLATIONS.en[key];
  if (str === undefined) return key;
  if (vars) {
    Object.keys(vars).forEach(k => {
      str = str.replace(new RegExp('\\{' + k + '\\}', 'g'), vars[k]);
    });
  }
  return str;
}

export const SUPPORTED_LANGUAGES = SUPPORTED_LANGS;

// BCP-47 locale per language code used for Intl.DateTimeFormat
const LOCALE_MAP = {
  pt: 'pt-PT',
  en: 'en-GB',
};

// One formatter per preset and locale. A timezone change replaces the old
// formatter instead of growing a cache for every timezone seen by the card.
const formats = {
  numeric: {day:'numeric', month:'numeric'},
  short: {day:'numeric', month:'short'},
  full: {day:'2-digit', month:'2-digit', year:'numeric'},
  weekday: {weekday:'short'},
  clock: {hour:'2-digit', minute:'2-digit', hourCycle:'h23'},
  dayKey: {year:'numeric', month:'2-digit', day:'2-digit'},
};
const formatters = new Map();

export function dateFormatter(preset, lang, timeZone) {
  const locale = preset === 'dayKey' ? 'en-CA' : LOCALE_MAP[lang] || 'en-GB';
  const key = preset + locale;
  const last = formatters.get(key);
  if (last && last.timeZone === timeZone) return last.formatter;
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat(locale, {...formats[preset], timeZone:timeZone || undefined});
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    formatter = new Intl.DateTimeFormat(locale, formats[preset]);
  }
  formatters.set(key, {timeZone, formatter});
  return formatter;
}

export function parseMatchDate(dateStr) {
  if (!dateStr || dateStr === 'N/A') return null;
  const str = String(dateStr).trim();

  // 1. Try native Date parse for ISO 8601 strings (YYYY-MM-DD...)
  const isoTime = Date.parse(str);
  if (!Number.isNaN(isoTime) && /^\d{4}/.test(str)) {
    return new Date(isoTime);
  }

  // 2. Check DD-MM-YYYY or DD/MM/YYYY HH:MM
  const dmy = str.match(/^(\d{2})[-/](\d{2})[-/](\d{4})(?:\s+(\d{2}):(\d{2}))?/);
  if (dmy) {
    const date = new Date(+dmy[3], +dmy[2] - 1, +dmy[1], +(dmy[4] || 0), +(dmy[5] || 0));
    return Number.isFinite(date.getTime()) ? date : null;
  }

  // 3. Fallback
  if (!Number.isNaN(isoTime)) return new Date(isoTime);
  return null;
}

export function parseMatchTimestamp(dateStr) {
  const date = parseMatchDate(dateStr);
  return date ? date.getTime() : 0;
}

// Compare the local calendar dates, independently of the length of the day.
// A Lisbon day can have 23 or 25 hours when daylight saving changes.
export function localDateParts(date, timeZone) {
  const parts = {};
  for (const {type,value} of dateFormatter('dayKey', null, timeZone).formatToParts(date)) {
    if (type !== 'literal') parts[type] = value;
  }
  return parts;
}

function localDay({year,month,day}) {
  return Date.UTC(+year, +month - 1, +day) / 86400000;
}

export function formatKickoff(match, lang, timeZone, now = Date.now()) {
  const date = parseMatchDate(match?.date_iso || match?.date);
  if (!date) return t('bracket.tbd', lang);
  const parts = localDateParts(date, timeZone);
  const distance = localDay(parts) - localDay(localDateParts(now, timeZone));
  const label = distance === 0 ? t('time.today', lang) :
    distance === 1 ? t('time.tomorrow', lang) : `${parts.day}/${parts.month}`;
  const time = match.time_tbd ? t('bracket.tbd',lang) : dateFormatter('clock',lang,timeZone).format(date);
  return `${label} · ${time}`;
}

// Find the next change of local date to the minute, even across DST. All
// cards in the same timezone can use the same deadline until it passes.
let midnight;
export function nextDayDelay(timeZone, now = Date.now()) {
  if (!midnight || midnight.zone !== timeZone || now < midnight.start || now >= midnight.end) {
    const days = dateFormatter('dayKey', null, timeZone);
    const today = days.format(now);
    let lo = Math.floor(now / 60000), hi = lo + 26 * 60;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (days.format(mid * 60000) === today) lo = mid;
      else hi = mid;
    }
    midnight = {zone:timeZone, start:now, end:hi * 60000};
  }
  return midnight.end - now;
}

export function formatMatchDate(dateStr, lang, timeZone) {
  const date = parseMatchDate(dateStr);
  if (!date) return '';
  const time = dateFormatter('clock', lang, timeZone).format(date);
  const days = dateFormatter('dayKey', null, timeZone);
  return days.format(date) === days.format(Date.now()) ? time
    : `${dateFormatter('numeric', lang, timeZone).format(date)} ${time}`;
}

export function formatDateOnly(dateStr, lang, timeZone) {
  const date = parseMatchDate(dateStr);
  return date ? dateFormatter('short', lang, timeZone).format(date) : '';
}

export function formatMatchDateFull(dateStr, lang, timeZone, timeTbd = false) {
  const date = parseMatchDate(dateStr);
  if (!date) return '';
  const weekday = dateFormatter('weekday', lang, timeZone).format(date).replace(/\.$/, '');
  const display = dateFormatter('full', lang, timeZone).format(date);
  const time = timeTbd ? t('bracket.tbd', lang) : dateFormatter('clock', lang, timeZone).format(date);
  return `${weekday} ${display} ${time}`;
}
