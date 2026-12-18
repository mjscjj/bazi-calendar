"""Create an isolated Xcode StoreKit test harness; never changes the release app."""
from pathlib import Path
import json
base = Path(__file__).resolve().parent
objects = {}
def add(key, isa, **kwargs):
    objects[key] = dict(isa=isa, **kwargs)
    return key
def ref(name,path,typ):
    return add(name,'PBXFileReference',path=path,lastKnownFileType=typ,sourceTree='<group>')
def build(name, file): return add(name,'PBXBuildFile',fileRef=file)
def phase(name,isa,files): return add(name,isa,buildActionMask=2147483647,files=files,runOnlyForDeploymentPostprocessing=0)
hostsrc=ref('H_SOURCE','Harness.swift','sourcecode.swift')
plugin=ref('P_SOURCE','../../shell/ios/App/App/FlowDayPurchase.swift','sourcecode.swift')
testsrc=ref('T_SOURCE','PurchaseTests.swift','sourcecode.swift')
config=ref('CONFIG','FlowDay.storekit','text')
capconfig=ref('CAPCONFIG','capacitor.config.json','text.json')
hprod=add('H_PRODUCT','PBXFileReference',path='StoreKitHarness.app',explicitFileType='wrapper.application',sourceTree='BUILT_PRODUCTS_DIR')
tprod=add('T_PRODUCT','PBXFileReference',path='PurchaseTests.xctest',explicitFileType='wrapper.cfbundle',sourceTree='BUILT_PRODUCTS_DIR')
pkg=add('PACKAGE','XCLocalSwiftPackageReference',relativePath='../../shell/node_modules/@capacitor/ios')
cap=add('CAP','XCSwiftPackageProductDependency',package=pkg,productName='Capacitor')
cap2=add('CAP2','XCSwiftPackageProductDependency',package=pkg,productName='Capacitor')
add('H_CAP','PBXBuildFile',productRef=cap)
add('T_CAP','PBXBuildFile',productRef=cap2)
phase('H_SOURCES','PBXSourcesBuildPhase',[build('H_S_BUILD',hostsrc),build('P_S_BUILD',plugin)])
phase('H_RES','PBXResourcesBuildPhase',[build('C_BUILD',config),build('CC_BUILD',capconfig)])
phase('H_FW','PBXFrameworksBuildPhase',['H_CAP'])
phase('T_SOURCES','PBXSourcesBuildPhase',[build('T_S_BUILD',testsrc)])
phase('T_RES','PBXResourcesBuildPhase',[])
phase('T_FW','PBXFrameworksBuildPhase',['T_CAP'])
common={'SDKROOT':'iphoneos','ARCHS':'$(ARCHS_STANDARD)','ONLY_ACTIVE_ARCH':'YES','IPHONEOS_DEPLOYMENT_TARGET':'16.0','SWIFT_VERSION':'5.0','CLANG_ENABLE_MODULES':'YES','CODE_SIGNING_ALLOWED':'NO','SWIFT_OPTIMIZATION_LEVEL':'-Onone','ENABLE_TESTABILITY':'YES','GENERATE_INFOPLIST_FILE':'YES'}
def configs(name,settings):
    ids=[]
    for cfg in ['Debug','Release']:
        ids.append(add(name+cfg,'XCBuildConfiguration',name=cfg,buildSettings={**common,**settings}))
    return add(name+'_CONFIGS','XCConfigurationList',buildConfigurations=ids,defaultConfigurationIsVisible=0,defaultConfigurationName='Debug')
hconfigs=configs('HC',{'PRODUCT_BUNDLE_IDENTIFIER':'zone.mindflow.flowday','PRODUCT_NAME':'StoreKitHarness','INFOPLIST_KEY_CFBundleDisplayName':'Flow Day StoreKit Test','INFOPLIST_KEY_UILaunchScreen_Generation':'YES','INFOPLIST_KEY_UIApplicationSceneManifest_Generation':'YES','TARGETED_DEVICE_FAMILY':'1,2','LD_RUNPATH_SEARCH_PATHS':'$(inherited) @executable_path/Frameworks'})
tconfigs=configs('TC',{'PRODUCT_BUNDLE_IDENTIFIER':'zone.mindflow.flowday.PurchaseTests','PRODUCT_NAME':'PurchaseTests','TEST_HOST':'$(BUILT_PRODUCTS_DIR)/StoreKitHarness.app/StoreKitHarness','BUNDLE_LOADER':'$(TEST_HOST)','LD_RUNPATH_SEARCH_PATHS':'$(inherited) @executable_path/Frameworks @loader_path/Frameworks'})
proxy=add('PROXY','PBXContainerItemProxy',containerPortal='PROJECT',proxyType=1,remoteGlobalIDString='HOST',remoteInfo='StoreKitHarness')
dep=add('DEP','PBXTargetDependency',target='HOST',targetProxy=proxy)
add('HOST','PBXNativeTarget',name='StoreKitHarness',productName='StoreKitHarness',productReference=hprod,productType='com.apple.product-type.application',buildConfigurationList=hconfigs,buildPhases=['H_SOURCES','H_FW','H_RES'],buildRules=[],dependencies=[],packageProductDependencies=[cap])
add('TEST','PBXNativeTarget',name='PurchaseTests',productName='PurchaseTests',productReference=tprod,productType='com.apple.product-type.bundle.unit-test',buildConfigurationList=tconfigs,buildPhases=['T_SOURCES','T_FW','T_RES'],buildRules=[],dependencies=[dep],packageProductDependencies=[cap2])
products=add('PRODUCTS','PBXGroup',children=[hprod,tprod],name='Products',sourceTree='<group>')
root=add('ROOT','PBXGroup',children=[hostsrc,plugin,testsrc,config,capconfig,products],sourceTree='<group>')
add('PROJECT','PBXProject',attributes={'LastUpgradeCheck':'2730'},buildConfigurationList=configs('PC',{}),compatibilityVersion='Xcode 14.0',developmentRegion='en',knownRegions=['en','Base'],mainGroup=root,productRefGroup=products,packageReferences=[pkg],projectDirPath='',projectRoot='',targets=['HOST','TEST'])
# Stable 24-character object IDs for Xcode.
ids={k:f'{1392:08X}{i:016X}' for i,k in enumerate(objects,1)}
def encode(v):
    if isinstance(v,dict): return '{ '+ ' '.join(json.dumps(k)+' = '+encode(x)+';' for k,x in v.items())+' }'
    if isinstance(v,list): return '( '+', '.join(encode(x) for x in v)+' )'
    if isinstance(v,int): return str(v)
    return json.dumps(ids.get(v,v))
project=base/'StoreKitHarness.xcodeproj';project.mkdir(exist_ok=True)
(project/'project.pbxproj').write_text('// !$*UTF8*$!\n'+encode({'archiveVersion':1,'classes':{},'objectVersion':60,'objects':{ids[k]:v for k,v in objects.items()},'rootObject':'PROJECT'})+'\n')
schemes=project/'xcshareddata/xcschemes';schemes.mkdir(parents=True,exist_ok=True)
def target(k,name): return f'<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="{ids[k]}" BuildableName="{name}" BlueprintName="{name.split(".")[0]}" ReferencedContainer="container:StoreKitHarness.xcodeproj"/>'
(schemes/'StoreKitHarness.xcscheme').write_text(f'''<?xml version="1.0" encoding="UTF-8"?>
<Scheme LastUpgradeVersion="2730" version="1.3">
<BuildAction parallelizeBuildables="YES" buildImplicitDependencies="YES"><BuildActionEntries><BuildActionEntry buildForTesting="YES" buildForRunning="YES" buildForProfiling="NO" buildForArchiving="NO" buildForAnalyzing="YES">{target('HOST','StoreKitHarness.app')}</BuildActionEntry></BuildActionEntries></BuildAction>
<TestAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.IDEFoundation.Launcher.LLDB" shouldUseLaunchSchemeArgsEnv="YES"><Testables><TestableReference skipped="NO">{target('TEST','PurchaseTests.xctest')}</TestableReference></Testables></TestAction>
<LaunchAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.IDEFoundation.Launcher.LLDB" launchStyle="0" useCustomWorkingDirectory="NO" ignoresPersistentStateOnLaunch="NO" debugDocumentVersioning="YES" debugServiceExtension="internal" allowLocationSimulation="YES"><BuildableProductRunnable runnableDebuggingMode="0">{target('HOST','StoreKitHarness.app')}</BuildableProductRunnable><StoreKitConfigurationFileReference identifier="../../FlowDay.storekit"/></LaunchAction>
</Scheme>''')
(base/'capacitor.config.json').write_text(json.dumps({'appId':'zone.mindflow.flowday','appName':'Flow Day StoreKit Test','webDir':'public','server':{'url':'https://flowday.mindflow.zone/'}})+'\n')
