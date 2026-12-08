;(function(undefined) {
  'use strict';

  if (typeof sigma === 'undefined')
    throw 'sigma is not declared';

  // Initialize packages:
  sigma.utils.pkg('sigma.canvas.labels');

  /**
   * This hover renderer will basically display the label with a background.
   *
   * @param  {object}                   node     The node object.
   * @param  {CanvasRenderingContext2D} context  The canvas context.
   * @param  {configurable}             settings The settings function.
   */
  sigma.canvas.labels.def = function(node, context, settings) {
    var fontSize,
        prefix = settings('prefix') || '',
        size = node[prefix + 'size'];
    if (node.previouslySelected)
      return

    // serp-connect: headings over the facet clusters, always shown
    if (node.heading) {
      fontSize = settings('defaultLabelSize') + (node.heading === 1 ? 1 : -1);
      context.font = (node.heading === 1 ? 'bold ' : 'italic ') + fontSize + 'px ' + settings('font');
      context.fillStyle = node.headingColor || '#333';
      context.fillText(node.label,
        Math.round(node[prefix + 'x']),
        Math.round(node[prefix + 'y'] + fontSize / 3));
      return;
    }

    // smeets: use the hover renderer if node is selected,
    // i.e acting as a filter.
    if (node.selected) {
      sigma.canvas.hovers.def(node, context, settings)
      return
    }

    if (!node.showLabel && size < settings('labelThreshold'))
      return;

    if (!node.label || typeof node.label !== 'string')
      return;

    fontSize = (settings('labelSize') === 'fixed') ?
      settings('defaultLabelSize') :
      settings('labelSizeRatio') * size;

    context.font = (settings('fontStyle') ? settings('fontStyle') + ' ' : '') +
      fontSize + 'px ' + settings('font');
    context.fillStyle = (settings('labelColor') === 'node') ?
      (node.color || settings('defaultNodeColor')) :
      settings('defaultLabelColor');

    context.fillText(
      node.label,
      Math.round(node[prefix + 'x'] + size + 3),
      Math.round(node[prefix + 'y'] + fontSize / 3)
    );
  };
}).call(this);
