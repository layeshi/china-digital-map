const skill = wx.modelContext.createSkill('ai/atlas')
skill.registerAPI('searchAtlas', require('./search'))
skill.registerAPI('queryIndicators', require('./indicators').queryIndicators)
skill.registerAPI('queryFeatures', require('./features').queryFeatures)
