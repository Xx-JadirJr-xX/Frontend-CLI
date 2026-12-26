// Everything is mocked: nothing is saved, and it all goes back when the page reloads.
document.querySelector('[aria-label="Fechar"]').onclick = () => close();
for (const chip of document.querySelectorAll('.filtros button')) {
  chip.onclick = () => {
    for (const other of chip.parentElement.children) {
      other.ariaPressed = String(other === chip);
      other.className = other === chip ? 'filtroAtivo' : 'filtro';
    }
  };
}
for (const toggle of document.querySelectorAll('[role=switch]')) {
  toggle.onclick = () => {
    const on = toggle.ariaChecked !== 'true';
    toggle.ariaChecked = String(on);
    toggle.className = on ? 'chave' : 'chaveFora';
    toggle.firstElementChild.className = on ? 'bola' : 'bolaFora';
    document.querySelector('.salvar').disabled = false;
  };
}
