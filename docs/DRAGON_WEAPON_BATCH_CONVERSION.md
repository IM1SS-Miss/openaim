# Dragon 武器批量转换验证

已完成第二批 Dragon 武器的原生包验证。

| 武器 | openVaim ID | 顶点 | 三角形 | 状态 |
|---|---|---:|---:|---|
| Vandal | `dragon-vandal` | 10,961 | 15,356 | 已验证 |
| Judge | `dragon-judge` | 10,292 | 14,369 | 已验证 |
| Operator | `dragon-operator` | 28,668 | 15,018 | 已验证 |

重新生成 Judge 或 Operator

```powershell
node tools/import-reverse-dragon-weapon.cjs judge
node tools/import-reverse-dragon-weapon.cjs operator
node scripts/check-skins.cjs
```

这批转换复用 openVaim 已有的对应武器骨架和动作，替换 Dragon 枪体及材质贴图。每个包都通过 `validatePair`，并且已经出现在自定义皮肤扫描结果中。
