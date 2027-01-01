# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

## [14.1.6] - 2027-01-01

- Fixed the compendium migration starting again on every GM login. Since 14.1.5 a compendium with an actor that could not be migrated was never recorded as finished, so the whole compendium was loaded and tried again each time. Each compendium is now tried once; actors that fail are named in the console and keep their old data, which Pathfinder still converts when they are opened.

## [14.1.5] - 2026-12-25

- A compendium whose actors could not all be migrated is no longer recorded as finished. It is tried again on the next load, a warning names how many actors are left, and the console names each one.

## [14.1.4] - 2026-12-25

- Fixed every skill and spellbook being created twice ("identifier used multiple times" on the sheet): this module ran its migration at the same time as Pathfinder's own. It now waits for Pathfinder to finish. Worlds already affected must be restored from a backup and migrated again.

## [14.1.3] - 2026-12-25

- Fixed data loss in the Pathfinder 12 migration: when Pathfinder could not create the skill, spellbook or movement items for an actor, the old data was still removed, leaving the actor with no skills. The old data is now only removed after the new items are saved; an actor that fails stays pending and is tried again on the next load. Actors already affected must be restored from a backup.

## [14.1.2] - 2026-12-25

- Formulas that use Pathfinder 11 skill names, such as `@skills.per.rank` or `@skills.kar.rank`, are rewritten to the Pathfinder 12 names (`@skills.perception.rank`, `@skills.knowledge.subSkills.arcana.rank`). This removes the "Skill ID is deprecated" console errors, and knowledge skills work in formulas again. World documents and compendiums are scanned once more for this.

## [14.1.1] - 2026-12-25

- Fixed "Cannot read properties of null (reading 'acrobatics')" during the Pathfinder 12 migration. Pathfinder 12.1 loses its skill list when its skill settings change; the list is now kept. Actors that failed are migrated again on the next reload.
- Old formulas such as `@abilities.str.total > 0 ? 4 : 0`, which Pathfinder 12 can no longer read ("Expected ... but \">\" found"), are rewritten as `ifelse(gt(@abilities.str.total, 0), 4, 0)`. This runs once for world actors, items and unlinked tokens, and for every world and module Pathfinder compendium.

## [14.1.0] - 2026-12-25

- Brings the Foundry V14 line level with the V13 line (0.5.1). For Foundry 14.371 and Pathfinder 1e 12.
- Added **Combat Turn Times**: a **Turn Times** button in the Combat Tracker opens a window showing how long each combat turn took, by character (or by the GM running NPCs), with turns after a wild magic surge tracked separately. A combat's times are saved when its encounter is deleted.
- Roll Stats: click a character to see every recorded roll, newest first. Take 10, Take 20, and manually entered d20 results are no longer counted.
- Surge cards that rolled a surge have a **Generate with AI** button when the Critical Fail AI module (`critical-fail-ai`) is active. It opens that module's Surge Generator with the spell name, level type, level, and rolled severity filled in.
- Fixed Max Shield bonuses from items being saved into an actor's shield and then added again.
- Shield and burn cards in the Health Monitor log go to GMs and to players who can see that actor.
- Uses the Pathfinder 1e 12 hook names (`pf1.init`, `pf1.action.*`, `pf1.damage.*`, `pf1.item.card.configure`) instead of the deprecated 11.x names.
- The Astral Sphinx's Archive Injunction marks its area with a Region, because Foundry 14 has no Measured Templates.

- Added **Shield Regeneration** and **Shield Fast Healing** to actors whose shield is shown: they restore shield points at the start of the creature's turn in combat, like PF1 regeneration and fast healing do for hit points. Regeneration can list damage types that stop it (for example `5/acid, fire`). Both are also Change targets under Health.
- Added **Configure Surges** to the module settings: world-wide surge chance scaling (% per spell level, % per sphere CL), a named surge area with a chance multiplier and flat bonus, and an editable severity table (names, % chance of each band, add or remove bands). Surge cards show the active surge area.
- Added damage min/max buttons to Pathfinder attack cards: set all damage, or one damage line, to the dice's minimum or maximum, with a Reset button. The change is saved on the chat message, so Apply Damage uses it. Setting: Damage min/max buttons.
- The same buttons work on `/d`, `/damage`, `/h`, and `/heal` cards, for the whole roll or for each dice group in the roll breakdown.
- Turned on the module socket channel, so Astral shield and burn changes now float over tokens for every connected player, not just the one who made the change.
- Module compendiums are migrated to Pathfinder v14 again whenever their module version changes, so documents added from the V13 line (such as new monsters in Critical Fail Shared) get the v14 skill and spellcasting migration. Documents that are already migrated are skipped.

## [14.0.5] - 2026-10-20

- Updated the module for Foundry V14 and the corresponding Pathfinder 1e changes.
- Added V14 migration support, including repairs for background skill sets and cleanup of outdated skill data.
- Improved Mananite ammunition handling and migration, Astral shield and burn behavior, and Surge integration with action sheets.
- Removed the unused Spheres of Guile API integration and refined the module styling.

## [0.4.3] - 2026-10-19

- Added Astral energy shields with actor-sheet controls, damage absorption, and token health bar integration.
- Added burn tracking beside nonlethal damage, including unconsciousness and recovery handling.
- Added shield and burn health tracking, including floating token messages and Koboldworks Health Monitor integration.
- Added Astral Sphinx support, including its energy field and related combat behavior.

## [0.3.0] - 2026-10-02

- Added Mananite ammunition support, settings, and an API for managing crystals and caster guns.
- Expanded the Spheres of Guile feature with extra sphere registration.
- Added the Roll Stats GM tool for recording and analyzing PC d20 rolls, damage, and healing.

## [0.2.0] - 2026-09-29

- Added Spheres of Guile support, with a Spheres-tab display for skill talents and ranks.
- Added module settings and an API for the Guile feature.

## [0.1.0] - 2026-07-11

- Initial release with Surge Chance features.
