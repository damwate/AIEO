import zipfile

jar = '/application/webapps/ecog/bms/bms.jar'
name = 'BOOT-INF/classes/static/views/saleOrder/scheme_detail_preview_v2.html'
text = zipfile.ZipFile(jar).read(name).decode('utf-8')
new_words = ['综合报价', '零售报价', '人工服务报价', '购买数量', '单件价格', '产品价格', '人工价格', '厚度：']
old_words = ['购买pcs', '每pcs单价', '产品清单', '人工服务清单']
print('== NEW strings (expect >0) ==')
for w in new_words:
    print(f'{w}: {text.count(w)}')
print('== OLD strings (visible-table area cleaned; export area retains) ==')
for w in old_words:
    print(f'{w}: {text.count(w)}')
